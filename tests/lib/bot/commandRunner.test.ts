import { MessageFlags } from "discord.js";
import { type Command } from "@core/command";
import { UserFacingError } from "@core/errors";
import {
	ALLOWED_IN_DASHBOARD,
	DashboardInteraction,
	DashboardOptions,
	namesIn,
	NEVER_IN_DASHBOARD,
	optionsFor,
	runnableInDashboard,
	serialiseReply,
} from "@lib/bot/commandRunner.util";
import { embed } from "@lib/discord/embeds.util";
import { createMockClient } from "@tests/helpers/mocks";

const OWNER = { id: "100000000000000001", username: "owner" };

function commandWith(overrides: Partial<Command> = {}): Command {
	return {
		name: "demo",
		description: "A demo command.",
		category: "info",
		options: [
			{ name: "text", description: "Some text.", type: "string" },
			{ name: "count", description: "A number.", type: "integer" },
			{ name: "yes", description: "A flag.", type: "boolean" },
			{ name: "who", description: "A user.", type: "user" },
		],
		run: () => Promise.resolve(),
		...overrides,
	};
}

function optionsFrom(args: Record<string, string | number | boolean>, guild: unknown = null): DashboardOptions {
	return new DashboardOptions(createMockClient(), guild as never, commandWith().options ?? [], null, args);
}

describe("the allowlist", () => {
	/** Opt-in, so a command added later does not become web-reachable by accident. */
	it("runs only what is on it", () => {
		expect(ALLOWED_IN_DASHBOARD.filter((name) => !runnableInDashboard(name))).toEqual([]);
		expect(runnableInDashboard("ban")).toBe(false);
		expect(runnableInDashboard("levelling")).toBe(false);
	});

	/** The never-list still refuses `/eval` if something adds it to the allowlist. */
	it("refuses the never-list even if something puts it on the allowlist", () => {
		for (const name of NEVER_IN_DASHBOARD) expect(runnableInDashboard(name)).toBe(false);
	});

	it("keeps the two lists disjoint", () => {
		expect(ALLOWED_IN_DASHBOARD.filter((name) => NEVER_IN_DASHBOARD.includes(name))).toEqual([]);
	});
});

describe("reading arguments", () => {
	it("reads each type it declares, and null for one not given", () => {
		expect(optionsFrom({ text: "hello" }).getString("text")).toBe("hello");
		expect(optionsFrom({ count: 7 }).getInteger("count")).toBe(7);
		expect(optionsFrom({}).getString("text")).toBeNull();
	});

	it("reads a boolean sent either as JSON or as a string", () => {
		expect(optionsFrom({ yes: true }).getBoolean("yes")).toBe(true);
		expect(optionsFrom({ yes: "true" }).getBoolean("yes")).toBe(true);
		expect(optionsFrom({ yes: "no" }).getBoolean("yes")).toBe(false);
	});

	it("refuses a missing required option with a sentence", () => {
		expect(() => optionsFrom({}).getString("text", true)).toThrow(UserFacingError);
	});

	/** An argument the command never declared cannot reach a getter. */
	it("drops an argument the command never declared", () => {
		const options = optionsFrom({ text: "fine", sneaky: "not declared" });

		expect(options.getString("sneaky")).toBeNull();
		expect(options.declaredNames).not.toContain("sneaky");
	});

	it("refuses a number that is not one, and an integer given as a decimal", () => {
		expect(() => optionsFrom({ count: "abc" }).getInteger("count")).toThrow(UserFacingError);
		expect(() => optionsFrom({ count: 1.5 }).getInteger("count")).toThrow(UserFacingError);
	});

	/** An id straight off a form reaches a cache lookup, so its shape is checked first. */
	it("refuses an id that is not a snowflake", () => {
		expect(() => optionsFrom({ who: "nonsense" }).getUser("who")).toThrow(UserFacingError);
	});

	it("resolves a user from the cache, and answers null for one Discord has not cached", () => {
		const client = createMockClient();
		client.users.cache.set(OWNER.id, OWNER as never);
		const options = new DashboardOptions(client, null, commandWith().options ?? [], null, { who: OWNER.id });

		expect(options.getUser("who")).toBe(OWNER);
		expect(optionsFrom({ who: "100000000000000099" }).getUser("who")).toBeNull();
	});

	it("resolves a channel and a role out of the guild it was given", () => {
		const channel = { id: "400000000000000001", name: "general" };
		const role = { id: "300000000000000001", name: "Member" };
		const guild = {
			channels: { cache: new Map([[channel.id, channel]]) },
			roles: { cache: new Map([[role.id, role]]) },
		};
		const declared = [
			{ name: "where", description: "A channel.", type: "channel" as const },
			{ name: "which", description: "A role.", type: "role" as const },
		];
		const options = new DashboardOptions(createMockClient(), guild as never, declared, null, {
			where: channel.id,
			which: role.id,
		});

		expect(options.getChannel("where")).toBe(channel);
		expect(options.getRole("which")).toBe(role);
	});

	/** Running without a server is legal for most of the allowlist, so a lookup then has nothing to find. */
	it("answers null for a channel when there is no server", () => {
		const declared = [{ name: "where", description: "A channel.", type: "channel" as const }];
		const options = new DashboardOptions(createMockClient(), null, declared, null, {
			where: "400000000000000001",
		});

		expect(options.getChannel("where")).toBeNull();
		expect(() => options.getChannel("where", true)).toThrow(UserFacingError);
	});

	/** There is no upload over this endpoint, and a command needing one should say so rather than get nothing. */
	it("refuses a required attachment plainly, and answers null for an optional one", () => {
		expect(() => optionsFrom({}).getAttachment("file", true)).toThrow(/cannot be sent from here/);
		expect(optionsFrom({}).getAttachment("file")).toBeNull();
	});
});

describe("optionsFor", () => {
	const parent = commandWith({
		options: undefined,
		subcommands: [
			{
				name: "info",
				description: "Info.",
				options: [{ name: "deep", description: "x", type: "string" }],
				run: jest.fn(),
			},
		],
	} as never);

	it("reads a subcommand's own options, or the top-level ones when none is named", () => {
		expect(optionsFor(parent, "info").map((option) => option.name)).toEqual(["deep"]);
		expect(optionsFor(commandWith(), null).map((option) => option.name)).toContain("text");
	});

	it("refuses a subcommand the command does not have", () => {
		expect(() => optionsFor(parent, "nope")).toThrow(UserFacingError);
	});
});

describe("the interaction adapter", () => {
	function interactionFor(request = { args: {} }): DashboardInteraction {
		return new DashboardInteraction(createMockClient(), commandWith(), OWNER as never, null, request);
	}

	it("captures a reply and a follow-up instead of sending them", async () => {
		const interaction = interactionFor();
		await interaction.reply({ content: "first" });
		await interaction.followUp({ content: "second" });

		expect(interaction.captured).toEqual([{ content: "first" }, { content: "second" }]);
		expect(interaction.replied).toBe(true);
	});

	it("captures an edit after a defer, so a two-step command still answers", async () => {
		const interaction = interactionFor();
		await interaction.deferReply();
		await interaction.editReply({ content: "eventually" });

		expect(interaction.deferred).toBe(true);
		expect(interaction.captured).toEqual([{ content: "eventually" }]);
	});

	/** A modal is a second Discord round trip with nowhere to go here, so it says so. */
	it("refuses a modal rather than hanging", () => {
		expect(() => interactionFor().showModal()).toThrow(UserFacingError);
	});

	/** There is no channel behind an HTTP request, and a command reading one should get null, not a fake. */
	it("has no channel", () => {
		expect(interactionFor().channel).toBeNull();
	});
});

describe("serialising what a command replied with", () => {
	it("turns content or a bare string into a text block, and an empty reply into nothing", () => {
		expect(serialiseReply({ content: "pong" })).toEqual([{ kind: "text", content: "pong" }]);
		expect(serialiseReply("pong")).toEqual([{ kind: "text", content: "pong" }]);
		expect(serialiseReply({ content: "" })).toEqual([]);
	});

	it("flattens an embed built by the bot into fields a browser can draw", () => {
		const built = embed({
			category: "owner",
			title: "Servers",
			description: "Two of them",
			fields: [{ name: "First", value: "one", inline: true }],
		});

		expect(serialiseReply({ embeds: [built] })).toEqual([
			expect.objectContaining({
				kind: "embed",
				title: "Servers",
				description: "Two of them",
				fields: [{ name: "First", value: "one", inline: true }],
			}),
		]);
	});

	/** Dropped buttons are named, so the reply does not look like less than it was. */
	it("names what it dropped: buttons, a Components V2 panel or an attachment", () => {
		const dropped = [
			serialiseReply({ content: "pick one", components: [{ type: 1 }] }),
			serialiseReply({ components: [{ type: 17 } as never], flags: MessageFlags.IsComponentsV2 } as never),
			serialiseReply({ files: ["card.png"] }),
		].map((outputs) => outputs.find((output) => output.kind === "dropped"));

		expect(dropped).toEqual([
			{ kind: "dropped", what: "buttons" },
			{ kind: "dropped", what: "panel" },
			{ kind: "dropped", what: "attachment" },
		]);
	});
});

/** A browser knows no ids, so without these every mention in a reply read as somebody unknown. */
it("names who, what role and what channel a reply mentions, leaving out what the bot does not know", () => {
	const [person, role, channel, stranger] = ["1", "2", "3", "4"].map((digit) => digit.repeat(18)) as [
		string,
		string,
		string,
		string,
	];
	const client = { users: { cache: new Map([[person, { displayName: "Olivia" }]]) } } as never;
	const guild = {
		roles: { cache: new Map([[role, { name: "Admin" }]]) },
		channels: { cache: new Map([[channel, { name: "general" }]]) },
	} as never;
	const outputs = serialiseReply(`<@${person}> <@&${role}> <#${channel}> <@${stranger}>`);

	expect(namesIn(outputs, client, guild)).toEqual({
		people: { [person]: { name: "Olivia" } },
		roles: { [role]: { name: "Admin" } },
		channels: { [channel]: "general" },
	});
});
