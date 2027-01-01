import { Collection, type Message, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { checkCommand } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { defineCommand } from "@core/command";
import { createLogger } from "@core/logger";
import { runMessageHandlers } from "@core/message";
import { activityRecorder } from "@lib/bot/activityLog.util";
import { createMockChannel } from "@tests/helpers/mocks";

const prefixConfig = { prefix: "t?", isEnabled: true };

jest.mock("@database/repositories/prefixRepository", () => ({
	getPrefixConfig: jest.fn(() => Promise.resolve(prefixConfig)),
}));
// Routing a message to the right command; the checks have their own tests.
jest.mock("@core/checks", () => ({
	checkCommand: jest.fn(() => Promise.resolve(null)),
	clearCooldowns: jest.fn(),
}));

// Imported after the mocks so the handler picks them up.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const handler = require("@events/message/prefixCommands.event").default as {
	run(message: Message, client: TestifyClient): Promise<boolean | void>;
};

const BOT = "111111111111111111";

const ping = jest.fn();
const settings = jest.fn();

function fakeClient(): TestifyClient {
	const commands = new Collection<string, ReturnType<typeof defineCommand>>();
	commands.set("ping", defineCommand({ name: "ping", description: "Pings.", category: "info", run: ping }));
	commands.set(
		"welcome",
		defineCommand({
			name: "welcome",
			description: "Welcome messages.",
			category: "settings",
			subcommands: [{ name: "set", description: "Sets it.", aliases: ["setwelcome"], run: settings }],
		}),
	);

	return {
		commands,
		aliases: new Collection<string, string>([["setwelcome", "welcome set"]]),
		messageHandlers: [handler],
		logger: createLogger("fatal", false),
		user: { id: BOT },
		isOwner: () => false,
		shardlens: null,
	} as unknown as TestifyClient;
}

function fakeMessage(content: string, inGuild = true): Message & { sent: unknown[] } {
	const sent: unknown[] = [];
	return {
		sent,
		content,
		system: false,
		webhookId: null,
		author: { id: "222", bot: false, username: "alice" },
		member: { id: "222" },
		guild: inGuild ? { id: "444" } : null,
		guildId: inGuild ? "444" : null,
		channel: createMockChannel({ isDMBased: () => !inGuild } as never),
		client: { users: { cache: new Collection() } },
		mentions: { users: new Collection() },
		attachments: new Collection(),
		reply: jest.fn((payload: unknown) => {
			sent.push(payload);
			return Promise.resolve({ id: "9", edit: jest.fn(() => Promise.resolve({ id: "9" })) });
		}),
	} as unknown as Message & { sent: unknown[] };
}

describe("the prefix handler", () => {
	beforeEach(() => {
		ping.mockClear();
		settings.mockClear();
	});

	it("runs one typed with a mention instead", async () => {
		await runMessageHandlers(fakeMessage(`<@${BOT}> ping`), fakeClient());
		expect(ping).toHaveBeenCalledTimes(1);
	});

	/** The SDK never reads a message, so it counts a prefix run beside slash runs only by the name the bot matched. */
	it("tells Shardlens the command it matched, by its own name, and never what was typed", async () => {
		const trackMessageCommand = jest.fn();
		const client = Object.assign(fakeClient(), { shardlens: { trackMessageCommand }, env: {} });
		const message = fakeMessage("t?setwelcome some words");

		await runMessageHandlers(message, client);

		expect(trackMessageCommand).toHaveBeenCalledTimes(1);
		const [sent, run] = trackMessageCommand.mock.calls[0] as [Message, Record<string, unknown>];
		expect(sent).toBe(message);
		expect(run).toEqual({ command: "welcome", sub: "set", durationMs: expect.any(Number) as number, failed: false });
		expect(JSON.stringify(run)).not.toMatch(/setwelcome|t\?|words/);
	});

	/**
	 * Only what the parser matched is a run, and a failure carries what was thrown for the SDK to judge and name by
	 * class: a `failed` beside it would count a refusal the bot explained as a failure.
	 */
	it("records a failure with what it threw, and nothing for a message that is no command", async () => {
		const trackMessageCommand = jest.fn();
		const client = Object.assign(fakeClient(), { shardlens: { trackMessageCommand }, env: {} });
		const failure = new TypeError("broke");
		ping.mockRejectedValueOnce(failure);

		await runMessageHandlers(fakeMessage("t?nosuchcommand"), client);
		expect(trackMessageCommand).not.toHaveBeenCalled();

		await runMessageHandlers(fakeMessage("t?ping"), client);
		expect(trackMessageCommand.mock.calls[0]?.[1]).toEqual({
			command: "ping",
			durationMs: expect.any(Number) as number,
			error: failure,
		});
	});

	/** Slash runs already send which options were filled in, so a prefix run sends the same names, never their values. */
	it("names the options given and never what was given for them", async () => {
		const trackMessageCommand = jest.fn();
		const client = Object.assign(fakeClient(), { shardlens: { trackMessageCommand }, env: {} });
		client.commands.set(
			"give",
			defineCommand({
				name: "give",
				description: "Gives.",
				category: "economy",
				options: [
					{ name: "amount", description: "How much.", type: "integer", required: true },
					{ name: "note", description: "Why.", type: "string" },
				],
				run: jest.fn(),
			}),
		);

		await runMessageHandlers(fakeMessage("t?give 500"), client);

		const run = trackMessageCommand.mock.calls[0]?.[1] as Record<string, unknown>;
		expect(run).toMatchObject({ command: "give", options: ["amount"] });
		expect(JSON.stringify(run)).not.toContain("500");
	});

	/** A refused run is not a run, so it is counted apart, with its reason and the command's own name. */
	it("counts a refusal by its reason and runs nothing", async () => {
		const track = jest.fn();
		const trackMessageCommand = jest.fn();
		const client = Object.assign(fakeClient(), {
			shardlens: { track, trackMessageCommand },
			env: {},
			timers: { after: jest.fn() },
		});
		jest.mocked(checkCommand).mockResolvedValueOnce({ failure: "Slow down.", reason: "cooldown", detail: null });

		await runMessageHandlers(fakeMessage("t?ping"), client);

		expect(ping).not.toHaveBeenCalled();
		expect(trackMessageCommand).not.toHaveBeenCalled();
		expect(track).toHaveBeenCalledWith(
			"command_refused",
			{ command: "ping", reason: "cooldown", surface: "prefix" },
			{ guildId: "444" },
		);
	});

	/** Somebody trying a developer command where the bot cannot write must still be in the owner's audit trail. */
	it("records a refused owner-only command even when the refusal cannot be posted", async () => {
		const client = Object.assign(fakeClient(), { env: {}, timers: { after: jest.fn() } });
		client.commands.set(
			"eval",
			defineCommand({ name: "eval", description: "Runs.", category: "owner", ownerOnly: true, run: jest.fn() }),
		);
		jest.mocked(checkCommand).mockResolvedValueOnce({ failure: "Owners only.", reason: "owner_only", detail: null });
		const message = fakeMessage("t?eval");
		jest.mocked(message.reply).mockRejectedValue(new Error("Missing Permissions"));

		await runMessageHandlers(message, client);

		expect(activityRecorder.pending()).toContainEqual(
			expect.objectContaining({ name: "eval", developer: true, outcome: "refused", reason: "owner_only" }),
		);
	});

	it("runs only what reopens the channel where it cannot answer, and says so in a direct message", async () => {
		const client = fakeClient();
		const unlock = jest.fn();
		client.commands.set(
			"unlock",
			defineCommand({
				name: "unlock",
				description: "Unlocks.",
				category: "moderation",
				opensChannel: true,
				run: unlock,
			}),
		);
		const message = fakeMessage("t?ping");
		const send = jest.fn(() => Promise.resolve());
		const readOnly = new PermissionsBitField(PermissionFlagsBits.ViewChannel);
		const channel = createMockChannel({ permissionsFor: () => readOnly, toString: () => "<#555>" } as never);
		Object.assign(message, { channel, inGuild: () => true });
		Object.assign(message.author, { send });

		await runMessageHandlers(message, client);
		await runMessageHandlers(message, client);

		expect(ping).not.toHaveBeenCalled();
		expect(send).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(send.mock.calls)).toContain("<#555>");
		expect(activityRecorder.pending().at(-1)).toMatchObject({
			outcome: "refused",
			reason: "bot_lacks",
			detail: "Needs Send Messages, Embed Links and Read Message History in #general.",
		});

		await runMessageHandlers(Object.assign(message, { content: "t?unlock" }), client);
		expect(unlock).toHaveBeenCalled();
	});

	/** `/help` declares autocomplete, and refusing those made `t?help` fail. */
	it("runs a command that also offers autocomplete", async () => {
		const autocompleting = jest.fn();
		const client = fakeClient();
		client.commands.set(
			"help",
			defineCommand({
				name: "help",
				description: "Help.",
				category: "info",
				run: autocompleting,
				autocomplete: jest.fn(),
			}),
		);

		await runMessageHandlers(fakeMessage("t?help"), client);
		expect(autocompleting).toHaveBeenCalledTimes(1);
	});
});
