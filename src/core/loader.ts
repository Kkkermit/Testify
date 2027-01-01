import { basename, resolve, sep } from "node:path";
import { REST, Routes } from "discord.js";
import { globSync } from "glob";
import { isCategory } from "@config/categories";
import { type Button } from "@core/button";
import { type TestifyClient } from "@core/client";
import { buildSlashCommand, type Command, subcommandsOf } from "@core/command";
import { localiserFor, readCommandTranslations } from "@core/commandLocales";
import { buildContextMenu, type ContextMenu } from "@core/contextMenu";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { SetupError, toError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { type AnyEvent } from "@core/event";
import { MESSAGE_HANDLER, type MessageHandler } from "@core/message";
import { type BotFeature, partIsOff } from "@testify/shared";

/** `__dirname` is `src/core` while developing and `dist/core` after a build, and both trees have the same shape. */
const ROOT = resolve(__dirname, "..");

function find(pattern: string): string[] {
	return globSync(pattern, {
		cwd: ROOT,
		absolute: true,
		nodir: true,
		ignore: ["**/*.d.ts", "**/*.map", "**/*.test.*"],
	}).sort();
}

function importFile(file: string): unknown {
	// The one dynamic require, which is what lets a dropped-in file register itself.
	const loaded: unknown = require(file);
	if (typeof loaded === "object" && loaded !== null && "default" in loaded) {
		return loaded.default;
	}
	return loaded;
}

function fail(file: string, problem: string): never {
	throw new SetupError(`${file}\n  ${problem}`);
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

interface LoadCounts {
	commands: number;
	events: number;
	buttons: number;
	menus: number;
	messageHandlers: number;
}

/** Registers everything on disk except what a feature in `off` owns; the scripts leave `off` empty to see every part. */
export function loadEverything(client: TestifyClient, off: ReadonlySet<BotFeature> = new Set()): LoadCounts {
	const counts = {
		commands: loadCommands(client, off),
		buttons: loadButtons(client, off),
		menus: loadContextMenus(client, off),
		messageHandlers: loadMessageHandlers(client, off),
		events: loadEvents(client, off),
	};

	client.loaded = counts;
	return counts;
}

/** The command without the subcommands an off feature owns, or null when none of them is left. */
function withoutOffParts(command: Command, off: ReadonlySet<BotFeature>): Command | null {
	if (partIsOff(off, "commands", command.name)) return null;

	const subcommands = subcommandsOf(command);
	const kept = subcommands.filter((sub) => !partIsOff(off, "commands", `${command.name} ${sub.name}`));
	if (kept.length === subcommands.length) return command;
	// A command's own `run` is only what a prefix run naming no subcommand gets, so it goes with the last of them.
	if (kept.length === 0) return null;

	return { ...command, subcommands: kept };
}

function loadCommands(client: TestifyClient, off: ReadonlySet<BotFeature>): number {
	for (const file of find("commands/*/*.command.{js,ts}")) {
		const command = importFile(file);

		if (!isObject(command)) fail(file, "should `export default defineCommand({ … })`");
		if (typeof command.name !== "string" || !command.name) fail(file, "is missing `name`");
		if (typeof command.description !== "string" || !command.description) fail(file, "is missing `description`");
		if (typeof command.category !== "string" || !isCategory(command.category)) {
			fail(file, `has an unknown category: ${String(command.category)}`);
		}
		if (typeof command.run !== "function" && !Array.isArray(command.subcommands)) {
			fail(file, "needs either `run` or `subcommands`");
		}
		if (client.commands.has(command.name)) fail(file, `uses the command name "${command.name}" twice`);
		// The prefix reads an alias before a name, so an alias that is also a name would hide the command.
		if (client.aliases.has(command.name)) fail(file, `uses the command name "${command.name}", which is an alias`);

		const loadedCommand = withoutOffParts(command as unknown as Command, off);
		if (loadedCommand === null) continue;
		client.commands.set(loadedCommand.name, loadedCommand);

		const named: [string, string][] = [
			...(loadedCommand.aliases ?? []).map((alias): [string, string] => [alias, loadedCommand.name]),
			// Only aliases a subcommand asks for; registering every subcommand name would collide.
			...subcommandsOf(loadedCommand).flatMap((sub) =>
				(sub.aliases ?? []).map((alias): [string, string] => [alias, `${loadedCommand.name} ${sub.name}`]),
			),
		];

		for (const [alias, target] of named) {
			if (client.commands.has(alias)) fail(file, `uses the alias "${alias}", which is a command's name`);
			if (client.aliases.has(alias)) fail(file, `uses the alias "${alias}", which is already taken`);
			client.aliases.set(alias, target);
		}
	}

	return client.commands.size;
}

function loadButtons(client: TestifyClient, off: ReadonlySet<BotFeature>): number {
	for (const file of find("buttons/**/*.{js,ts}")) {
		const button = importFile(file);

		if (!isObject(button)) fail(file, "should `export default defineButton({ … })`");
		if (typeof button.id !== "string" || !button.id) fail(file, "is missing `id`");
		if (typeof button.run !== "function") fail(file, "is missing `run`");
		if (client.buttons.has(button.id)) fail(file, `uses the button id "${button.id}" twice`);
		if (partIsOff(off, "buttons", button.id)) continue;

		client.buttons.set(button.id, button as unknown as Button);
	}

	return client.buttons.size;
}

function loadContextMenus(client: TestifyClient, off: ReadonlySet<BotFeature>): number {
	for (const file of find("menus/*.menu.{js,ts}")) {
		const menu = importFile(file);

		if (!isObject(menu)) fail(file, "should `export default defineContextMenu({ … })`");
		if (typeof menu.name !== "string" || !menu.name) fail(file, "is missing `name`");
		if (typeof menu.description !== "string" || !menu.description) fail(file, "is missing `description`");
		if (menu.type !== "user" && menu.type !== "message") fail(file, "needs a `type` of user or message");
		if (typeof menu.switchedBy !== "string" || !menu.switchedBy) fail(file, "is missing `switchedBy`");
		if (typeof menu.run !== "function") fail(file, "is missing `run`");
		if (client.contextMenus.has(menu.name)) fail(file, `uses the menu name "${menu.name}" twice`);
		if (partIsOff(off, "menus", menu.name)) continue;

		client.contextMenus.set(menu.name, menu as unknown as ContextMenu);
	}

	return client.contextMenus.size;
}

function loadMessageHandlers(client: TestifyClient, off: ReadonlySet<BotFeature>): number {
	for (const file of find("events/message/**/*.event.{js,ts}")) {
		const handler = importFile(file);

		if (!isObject(handler)) fail(file, "should `export default defineMessageHandler({ … })`");
		if (typeof handler.name !== "string" || !handler.name) fail(file, "is missing `name`");
		if (typeof handler.run !== "function") fail(file, "is missing `run`");
		if (partIsOff(off, "messageHandlers", handler.name)) continue;

		client.messageHandlers.push(handler as unknown as MessageHandler);
	}

	client.messageHandlers.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
	return client.messageHandlers.length;
}

function loadEvents(client: TestifyClient, off: ReadonlySet<BotFeature>): number {
	// The trailing separator stops a sibling whose name starts with `message` being excluded too.
	const messageFolder = resolve(ROOT, "events", "message") + sep;
	const throttle = new ErrorThrottle();
	const files = find("events/**/*.event.{js,ts}").filter((file) => !file.startsWith(messageFolder));
	let count = 0;

	for (const file of files) {
		const event = importFile(file);

		if (!isObject(event)) fail(file, "should `export default defineEvent({ … })`");
		if (MESSAGE_HANDLER in event) {
			fail(file, "is a message handler, so it belongs in events/message/. Delete this stray copy of the folder");
		}
		if (typeof event.name !== "string" || !event.name) fail(file, "is missing `name`");
		if (typeof event.run !== "function") fail(file, "is missing `run`");
		if (partIsOff(off, "events", basename(file).replace(/\.event\.(js|ts)$/, ""))) continue;

		const handler = event as unknown as AnyEvent;
		const invoke = (...args: unknown[]): void => {
			void Promise.resolve(
				(handler.run as (client: TestifyClient, ...rest: unknown[]) => Promise<void> | void)(client, ...args),
			).catch((error: unknown) => {
				if (reportDatabaseTrouble(client.logger, "EVENT", error)) return;

				const err = toError(error);
				const repeats = throttle.repeats(`${handler.name}:${err.name}:${err.message}`);
				if (repeats === null) return;
				client.logger.error(
					{ err, event: handler.name, ...repeats },
					"[EVENT_ERROR] Something the bot does when Discord sends an event failed. The event field says which.",
				);
			});
		};

		if (event.once === true) client.once(handler.name, invoke);
		else client.on(handler.name, invoke);

		count += 1;
	}

	return count;
}

export const MAX_COMMANDS = 100;

export async function publishCommands(client: TestifyClient): Promise<number> {
	// Right-click actions have their own limit of five of each kind, apart from the hundred slash commands.
	if (client.commands.size > MAX_COMMANDS) {
		throw new SetupError(
			[
				`You have ${client.commands.size} commands and Discord allows ${MAX_COMMANDS}.`,
				"",
				"Group related ones under a shared parent rather than deleting them: move",
				"the file into a `subcommands/` folder, then expose it with `asSubcommand()`",
				"from the parent. `src/commands/fun/fun.command.ts` does exactly this.",
				"",
				"Subcommands do not count towards the limit, so one parent can hold 25.",
			].join("\n"),
		);
	}

	const localise = localiserFor(readCommandTranslations());
	const body = [
		...[...client.commands.values()].map((command) => buildSlashCommand(command, localise).toJSON()),
		...[...client.contextMenus.values()].map((menu) => buildContextMenu(menu, localise).toJSON()),
	];
	const rest = new REST({ version: "10" }).setToken(client.env.DISCORD_TOKEN);

	const guildId = client.env.DISCORD_DEV_GUILD_ID;
	const route = guildId
		? Routes.applicationGuildCommands(client.env.DISCORD_CLIENT_ID, guildId)
		: Routes.applicationCommands(client.env.DISCORD_CLIENT_ID);

	await rest.put(route, { body });

	client.logger.debug({ count: body.length, guildId: guildId ?? null }, "[COMMANDS] Published the commands.");

	return body.length;
}

export function publishScope(client: TestifyClient): string {
	return client.env.DISCORD_DEV_GUILD_ID === undefined
		? "every server"
		: `server ${client.env.DISCORD_DEV_GUILD_ID} only`;
}
