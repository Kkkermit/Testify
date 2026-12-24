import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { Collection } from "discord.js";
import { CATEGORIES } from "@config/categories";
import { type TestifyClient } from "@core/client";
import { buildSlashCommand, subcommandsOf } from "@core/command";
import { buildContextMenu } from "@core/contextMenu";
import { loadEverything, MAX_COMMANDS } from "@core/loader";
import { createLogger } from "@core/logger";
import { ALLOWED_IN_DASHBOARD } from "@lib/bot/commandRunner.util";

const bound: string[] = [];

function fakeClient(): TestifyClient {
	return {
		commands: new Collection(),
		aliases: new Collection(),
		buttons: new Collection(),
		contextMenus: new Collection(),
		messageHandlers: [],
		logger: createLogger("fatal", false),
		on: (name: string) => bound.push(name),
		once: (name: string) => bound.push(name),
	} as unknown as TestifyClient;
}

const client = fakeClient();
const counts = loadEverything(client);

describe("loadEverything", () => {
	it("finds the modules on disk", () => {
		expect(counts.commands).toBeGreaterThan(0);
		expect(counts.buttons).toBeGreaterThan(0);
		expect(counts.events).toBeGreaterThan(0);
		expect(counts.messageHandlers).toBeGreaterThan(0);
	});

	it("binds a listener for every event file", () => {
		const root = resolve(__dirname, "../../src/events");

		const count = (directory: string): number =>
			readdirSync(directory, { withFileTypes: true }).reduce((total, entry) => {
				// `events/message/` holds message handlers, which are not gateway listeners.
				if (entry.isDirectory()) return entry.name === "message" ? total : total + count(join(directory, entry.name));
				return entry.name.endsWith(".event.ts") ? total + 1 : total;
			}, 0);

		expect(counts.events).toBe(count(root));
	});

	it("binds the listeners the message handlers depend on", () => {
		expect(bound).toContain("messageCreate");
	});

	it("sorts message handlers by their order", () => {
		const orders = client.messageHandlers.map((handler) => handler.order ?? 100);
		expect([...orders].sort((a, b) => a - b)).toEqual(orders);
		// A caught message gets its author removed, so nothing may have reacted to it first.
		expect(client.messageHandlers.at(0)?.name).toBe("honeypot");
	});
});

describe("every command", () => {
	const commands = [...client.commands.values()];

	it("has a valid name, description and category", () => {
		const invalid = commands.filter(
			(command) =>
				!/^[a-z0-9-]{1,32}$/.test(command.name) ||
				command.description.length === 0 ||
				command.description.length > 100 ||
				!Object.keys(CATEGORIES).includes(command.category),
		);

		expect(invalid.map((command) => command.name)).toEqual([]);
	});

	it("builds a payload Discord accepts", () => {
		const refused = commands.flatMap((command) => {
			try {
				buildSlashCommand(command).toJSON();
				return [];
			} catch (error) {
				return [`${command.name}: ${String(error)}`];
			}
		});

		expect(refused).toEqual([]);
	});

	it("never mixes top-level options with subcommands", () => {
		const mixed = commands.filter((command) => subcommandsOf(command).length > 0 && (command.options?.length ?? 0) > 0);
		expect(mixed.map((command) => command.name)).toEqual([]);
	});

	it("puts every command in the folder its category names", () => {
		expect(commands.filter((command) => !(command.category in CATEGORIES))).toEqual([]);
	});
});

describe("every right-click action", () => {
	const menus = [...client.contextMenus.values()];

	it("is found on disk", () => {
		expect(counts.menus).toBe(menus.length);
		expect(menus.map((menu) => menu.name).sort()).toEqual(["Add to starboard", "Report message", "Time out", "Warn"]);
	});

	/** Discord takes five of each kind, and a sixth would refuse every command in the same registration. */
	it("stays within Discord's five of each kind", () => {
		for (const type of ["user", "message"]) {
			expect(menus.filter((menu) => menu.type === type).length).toBeLessThanOrEqual(5);
		}
	});

	/** A switch naming no command could never be turned off, so the action would outlive the command it belongs to. */
	it("is switched by a command that exists", () => {
		expect(menus.filter((menu) => !client.commands.has(menu.switchedBy)).map((menu) => menu.name)).toEqual([]);
	});

	it("builds a payload Discord accepts, only for servers", () => {
		for (const menu of menus) expect(buildContextMenu(menu).toJSON().contexts).toEqual([0]);
	});
});

describe("prefix aliases", () => {
	/** The prefix reads an alias before a name, so a clash in either order hid the command it shadowed. */
	it("refuses to load an alias that is a command's name, whichever is loaded first", () => {
		const [alias] = [...client.aliases.keys()];
		const [name] = [...client.commands.keys()];

		const aliasFirst = fakeClient();
		aliasFirst.aliases.set(name!, "elsewhere");
		expect(() => loadEverything(aliasFirst)).toThrow(`uses the command name "${name!}", which is an alias`);

		const nameFirst = fakeClient();
		nameFirst.commands.set(alias!, client.commands.get(name!)!);
		expect(() => loadEverything(nameFirst)).toThrow(`uses the alias "${alias!}", which is a command's name`);
	});

	it("points at a command, or a subcommand, that exists", () => {
		for (const [, target] of client.aliases) {
			const [name = "", subcommand] = target.split(" ");
			const command = client.commands.get(name);

			expect(command).toBeDefined();
			if (subcommand !== undefined) {
				expect(subcommandsOf(command!).map((sub) => sub.name)).toContain(subcommand);
			}
		}
	});
});

describe("every command's options", () => {
	const commands = [...client.commands.values()];

	/** Prefix commands fill options by position, so no required option follows an optional one. */
	it("never puts a required option after an optional one", () => {
		const offenders: string[] = [];

		for (const command of commands) {
			const groups: [string, typeof command.options][] = [
				[command.name, command.options],
				...subcommandsOf(command).map(
					(sub) => [`${command.name} ${sub.name}`, sub.options] as [string, typeof sub.options],
				),
			];

			for (const [label, options] of groups) {
				const firstOptional = (options ?? []).findIndex((option) => option.required !== true);
				const lastRequired = (options ?? []).map((option) => option.required === true).lastIndexOf(true);

				if (firstOptional !== -1 && lastRequired !== -1 && lastRequired > firstOptional) offenders.push(label);
			}
		}

		expect(offenders).toEqual([]);
	});
});

describe("the command count", () => {
	/** Discord refuses the whole batch over this limit. */
	it(`is within Discord's limit of ${MAX_COMMANDS}`, () => {
		expect(client.commands.size).toBeLessThanOrEqual(MAX_COMMANDS);
	});
});

describe("every button", () => {
	it("has a unique id with no separator in it", () => {
		for (const [id] of client.buttons) expect(id).not.toContain(":");
		expect(new Set(client.buttons.keys()).size).toBe(client.buttons.size);
	});
});

describe("the dashboard command allowlist", () => {
	it("names only real commands", () => {
		expect([...ALLOWED_IN_DASHBOARD].filter((name) => !client.commands.has(name))).toEqual([]);
	});

	it("offers nothing that opens a panel, which cannot render here", () => {
		for (const name of ALLOWED_IN_DASHBOARD) {
			expect(client.commands.get(name)?.category).not.toBe("settings");
		}
	});
});
