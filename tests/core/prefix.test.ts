import { type Message } from "discord.js";
import { type CommandOption, defineCommand, subcommandsOf } from "@core/command";
import { UserFacingError } from "@core/errors";
import { loadEverything } from "@core/loader";
import { parseMessage, PrefixInteraction } from "@core/prefix";
import { createMockClient } from "@tests/helpers/mocks";

const BOT = "111111111111111111";
const ALICE = "222222222222222222";
const BOB = "333333333333333333";

const alice = { id: ALICE, username: "alice" };
const bob = { id: BOB, username: "bob" };

interface FakeMessageParts {
	content?: string;
	mentions?: { id: string; username: string }[];
	attachments?: { url: string }[];
}

function fakeMessage(parts: FakeMessageParts = {}): Message {
	const sent: { content?: string; embeds?: unknown[] }[] = [];

	const message = {
		content: parts.content ?? "",
		author: alice,
		member: { id: ALICE },
		guild: {
			id: "444444444444444444",
			members: { cache: new Map([[BOB, { id: BOB, user: bob }]]) },
			channels: { cache: new Map([["555555555555555555", { id: "555555555555555555", name: "general" }]]) },
			roles: { cache: new Map([["666666666666666666", { id: "666666666666666666", name: "Staff" }]]) },
		},
		guildId: "444444444444444444",
		channel: { sendTyping: jest.fn(() => Promise.resolve()) },
		client: { users: { cache: new Map([[BOB, bob]]) } },
		mentions: { users: new Map((parts.mentions ?? []).map((user) => [user.id, user])) },
		attachments: new Map((parts.attachments ?? []).map((file, index) => [String(index), file])),
		sent,
		reply: jest.fn((payload: Record<string, unknown>) => {
			sent.push(payload);
			return Promise.resolve({
				id: "999",
				edit: jest.fn((next: Record<string, unknown>) => {
					sent.push(next);
					return Promise.resolve({ id: "999" });
				}),
			});
		}),
	};

	// discord.js collections are Maps with a `find`; the tests only need that much.
	(message.mentions.users as unknown as { find: unknown }).find = (fn: (value: unknown) => boolean) =>
		[...message.mentions.users.values()].find(fn);
	for (const cache of [message.guild.members.cache, message.guild.channels.cache, message.guild.roles.cache]) {
		(cache as unknown as { find: unknown }).find = (fn: (value: unknown) => boolean) => [...cache.values()].find(fn);
	}
	(message.attachments as unknown as { first: unknown }).first = () => [...message.attachments.values()][0];

	return message as unknown as Message;
}

describe("parseMessage", () => {
	/** A phone capitalises the first letter, so `T?help` was ignored while `t?help` worked. */
	it("accepts the prefix in any case", () => {
		expect(parseMessage("T?ban bob", "t?", BOT)).toMatchObject({ name: "ban", args: [{ value: "bob" }], prefix: "T?" });
		expect(parseMessage("tb!ping", "TB!", BOT)).toEqual({ name: "ping", args: [], prefix: "tb!" });
		expect(parseMessage("TB!ping", "tb!", BOT)).toEqual({ name: "ping", args: [], prefix: "TB!" });
		expect(parseMessage("r?ping", "t?", BOT)).toBeNull();
	});

	it("accepts a mention instead of the prefix", () => {
		expect(parseMessage(`<@${BOT}> ping`, "t?", BOT)).toEqual({ name: "ping", args: [], prefix: null });
		expect(parseMessage(`<@!${BOT}> ping`, "t?", BOT)).toEqual({ name: "ping", args: [], prefix: null });
	});

	/** A poll's question or a role's name has spaces in it, and would otherwise arrive as its first word. */
	it("keeps a quoted phrase in one piece, in any kind of quotes", () => {
		const words = (typed: string) => parseMessage(typed, "t?", BOT)?.args.map((word) => word.value);

		expect(words(`t?poll "Lunch today?" 'Pizza or pasta' maybe`)).toEqual(["Lunch today?", "Pizza or pasta", "maybe"]);
		expect(words("t?poll “It’s lunch” „Pizza oder Pasta“")).toEqual(["It’s lunch", "Pizza oder Pasta"]);
	});

	it("ignores the prefix on its own", () => {
		expect(parseMessage("t?", "t?", BOT)).toBeNull();
		expect(parseMessage("t?   ", "t?", BOT)).toBeNull();
	});
});

describe("options from a message", () => {
	const ban = defineCommand({
		name: "ban",
		description: "Bans someone.",
		category: "moderation",
		options: [
			{ name: "user", description: "Who.", type: "user", required: true },
			{ name: "reason", description: "Why.", type: "string" },
		],
		run: jest.fn(),
	});

	/** Every reason is typed as words after the user, so the last text option takes the rest of the line. */
	it("gives the last text option every word left, and an earlier one a single word", () => {
		const note = defineCommand({
			name: "note",
			description: "Notes.",
			category: "community",
			options: [
				{ name: "title", description: "Title.", type: "string", required: true },
				{ name: "count", description: "How many.", type: "integer" },
				{ name: "body", description: "Body.", type: "string" },
			],
			run: jest.fn(),
		});
		const { options } = new PrefixInteraction(fakeMessage(), note, ["Shopping", "3", "milk", "and", "eggs"]);

		expect([options.getString("title"), options.getInteger("count"), options.getString("body")]).toEqual([
			"Shopping",
			3,
			"milk and eggs",
		]);
		expect(
			new PrefixInteraction(fakeMessage(), ban, [BOB, "spamming", "in", "general"]).options.getString("reason"),
		).toBe("spamming in general");
	});

	it("leaves free text as it was written, and takes the quotes off one quoted phrase", () => {
		const reasonFor = (typed: string) =>
			new PrefixInteraction(
				fakeMessage(),
				ban,
				parseMessage(`t?ban ${BOB} ${typed}`, "t?", BOT)!.args,
			).options.getString("reason");

		expect(reasonFor('said "go  away"\nthen left')).toBe('said "go  away"\nthen left');
		expect(reasonFor('"being rude"')).toBe("being rude");
	});

	it("resolves a mentioned user", () => {
		const message = fakeMessage({ mentions: [bob] });
		const input = new PrefixInteraction(message, ban, [`<@${BOB}>`, "spamming"]);

		expect(input.options.getUser("user", true).id).toBe(BOB);
	});

	/** An ID worked only for somebody already cached, so `t?ban <id>` missed anybody who had left. */
	it("fetches a user given by an ID the cache does not hold, before the command reads it", async () => {
		const stranger = { id: "777777777777777777", username: "gone", bot: false };
		const message = fakeMessage();
		const users = message.client.users as unknown as { cache: Map<string, unknown>; fetch?: jest.Mock };
		const members = message.guild!.members as unknown as { fetch?: jest.Mock };
		members.fetch = jest.fn(() => Promise.reject(new Error("Unknown Member")));
		users.fetch = jest.fn((id: string) => {
			users.cache.set(id, stranger);
			return Promise.resolve(stranger);
		});
		const input = new PrefixInteraction(message, ban, [stranger.id, "raiding"]);

		expect(() => input.options.getUser("user")).toThrow(UserFacingError);
		await input.options.prepare();

		expect(users.fetch).toHaveBeenCalledWith(stranger.id);
		expect(input.options.getUser("user", true).id).toBe(stranger.id);

		users.cache.delete(stranger.id);
		users.fetch.mockClear();
		await new PrefixInteraction(message, ban, [`<@${stranger.id}>`]).options.prepare();
		expect(users.fetch).toHaveBeenCalledWith(stranger.id);
	});

	it("does not ask Discord about somebody already cached, or about a name", async () => {
		const message = fakeMessage();
		const users = message.client.users as unknown as { fetch?: jest.Mock };
		users.fetch = jest.fn();

		await new PrefixInteraction(message, ban, [BOB]).options.prepare();
		await new PrefixInteraction(message, ban, ["bob"]).options.prepare();

		expect(users.fetch).not.toHaveBeenCalled();
	});

	/** A missing subcommand is reported by the command's error boundary, not by the lookup ahead of it. */
	it("leaves a malformed command for the command itself to refuse", async () => {
		const grouped = defineCommand({
			name: "warn",
			description: "Warns.",
			category: "moderation",
			subcommands: [
				{
					name: "create",
					description: "Warn.",
					options: [{ name: "user", description: "Who.", type: "user", required: true }],
					run: jest.fn(),
				},
			],
		});

		await expect(
			new PrefixInteraction(fakeMessage(), grouped, ["nonsense"]).options.prepare(),
		).resolves.toBeUndefined();
	});

	it("parses numbers and rejects nonsense", () => {
		const command = defineCommand({
			name: "clear",
			description: "Clears messages.",
			category: "moderation",
			options: [{ name: "count", description: "How many.", type: "integer", required: true }],
			run: jest.fn(),
		});

		expect(new PrefixInteraction(fakeMessage(), command, ["25"]).options.getInteger("count", true)).toBe(25);
		expect(() => new PrefixInteraction(fakeMessage(), command, ["lots"]).options.getInteger("count", true)).toThrow(
			UserFacingError,
		);
	});

	/** Discord takes no integer past 2^53, but `1e300` is a whole number to JavaScript, so `t?give` could hand it out. */
	it("refuses a number past what Discord would take, where the option sets no maximum", () => {
		const give = defineCommand({
			name: "give",
			description: "Gives.",
			category: "economy",
			options: [{ name: "amount", description: "How much.", type: "integer", required: true, min: 1 }],
			run: jest.fn(),
		});
		const read = (typed: string) => () =>
			new PrefixInteraction(fakeMessage(), give, [typed]).options.getInteger("amount");

		expect(read("1e300")).toThrow(UserFacingError);
		expect(read(String(Number.MAX_SAFE_INTEGER))()).toBe(Number.MAX_SAFE_INTEGER);
	});

	/** `t?play never gonna give you up` searched for "never", and `t?ban @bob being rude` failed on "rude". */
	it("gives a text option every word the options after it cannot take", () => {
		const client = createMockClient();
		loadEverything(client);
		const read = (name: string, args: string[], attachments: { url: string }[] = []) =>
			new PrefixInteraction(fakeMessage({ mentions: [bob], attachments }), client.commands.get(name)!, args).options;

		const cases: [string, () => unknown, unknown][] = [
			[
				"play",
				() => read("play", ["never", "gonna", "give", "you", "up"]).getString("query"),
				"never gonna give you up",
			],
			["lock reason", () => read("lock", ["raid", "in", "progress"]).getString("reason"), "raid in progress"],
			["lock channel", () => read("lock", ["raid", "in", "progress"]).getChannel("channel"), null],
			["lock both", () => read("lock", ["general", "raid"]).getChannel("channel")?.id, "555555555555555555"],
			["lock typo", () => read("lock", ["#genral", "raid"]).getString("reason"), "raid"],
			["play next", () => read("play", ["never", "gonna", "true"]).getBoolean("next"), true],
			["play next query", () => read("play", ["never", "gonna", "true"]).getString("query"), "never gonna"],
			["ban reason", () => read("ban", [`<@${BOB}>`, "being", "very", "rude"]).getString("reason"), "being very rude"],
			["ban days", () => read("ban", [`<@${BOB}>`, "being", "rude", "3"]).getInteger("delete-days"), 3],
			["ban one word", () => read("ban", [`<@${BOB}>`, "3"]).getString("reason"), "3"],
			["say", () => read("say", ["hello", "everyone", "<#555555555555555555>"]).getString("message"), "hello everyone"],
			["sticker name", () => read("add", ["sticker", "cool", "😎"], [{ url: "x" }]).getString("name"), "cool"],
			["sticker tags", () => read("add", ["sticker", "cool", "😎"], [{ url: "x" }]).getString("tags"), "😎"],
		];
		const wrong = cases.flatMap(([label, get, wanted]) => {
			let got: unknown;
			try {
				got = get();
			} catch (error) {
				got = error instanceof Error ? error.message : error;
			}
			return got === wanted ? [] : [`${label}: ${String(got)}`];
		});

		expect(wrong).toEqual([]);
	});

	it("reads a yes or a no in the words people type, and refuses anything else", () => {
		const command = defineCommand({
			name: "toggle",
			description: "Toggles.",
			category: "settings",
			options: [{ name: "on", description: "On.", type: "boolean" }],
			run: jest.fn(),
		});
		const read = (word?: string): boolean | null =>
			new PrefixInteraction(fakeMessage(), command, word === undefined ? [] : [word]).options.getBoolean("on");

		expect([read("Yes"), read("on"), read("1"), read("no"), read("off"), read()]).toEqual([
			true,
			true,
			true,
			false,
			false,
			null,
		]);
		expect(() => read("enable")).toThrow(UserFacingError);
	});

	it("finds a role by mention, by ID or by name, and refuses a name no role has", () => {
		const command = defineCommand({
			name: "give",
			description: "Gives a role.",
			category: "moderation",
			options: [{ name: "role", description: "Which.", type: "role" }],
			run: jest.fn(),
		});
		const role = (word: string): string | null =>
			new PrefixInteraction(fakeMessage(), command, [word]).options.getRole("role")?.id ?? null;

		expect([role("<@&666666666666666666>"), role("666666666666666666"), role("staff")]).toEqual([
			"666666666666666666",
			"666666666666666666",
			"666666666666666666",
		]);
		expect(() => role("Admins")).toThrow(UserFacingError);
		expect(new PrefixInteraction(fakeMessage(), command, []).options.getRole("role")).toBeNull();
	});

	it("resolves a channel from a mention", () => {
		const command = defineCommand({
			name: "say",
			description: "Says something.",
			category: "moderation",
			options: [{ name: "channel", description: "Where.", type: "channel" }],
			run: jest.fn(),
		});

		const input = new PrefixInteraction(fakeMessage(), command, ["<#555555555555555555>"]);
		expect(input.options.getChannel("channel")?.id).toBe("555555555555555555");
		expect(new PrefixInteraction(fakeMessage(), command, ["#general"]).options.getChannel("channel")?.id).toBe(
			"555555555555555555",
		);
		expect(() => new PrefixInteraction(fakeMessage(), command, ["#random"]).options.getChannel("channel")).toThrow(
			UserFacingError,
		);
	});

	it("refuses a person it cannot find rather than reading them as left out", () => {
		const command = defineCommand({
			name: "clear",
			description: "Clears messages.",
			category: "moderation",
			options: [{ name: "user", description: "Whose.", type: "user" }],
			run: jest.fn(),
		});
		const user = (words: string[]) => new PrefixInteraction(fakeMessage(), command, words).options.getUser("user");

		expect(() => user(["somebody"])).toThrow(UserFacingError);
		expect(user([])).toBeNull();
	});
});

describe("subcommands from a message", () => {
	const welcome = defineCommand({
		name: "welcome",
		description: "Welcome messages.",
		category: "settings",
		subcommands: [
			{
				name: "set",
				description: "Sets it.",
				options: [{ name: "channel", description: "Where.", type: "channel", required: true }],
				run: jest.fn(),
			},
			{ name: "remove", description: "Removes it.", run: jest.fn() },
		],
	});

	it("asks for a subcommand only when the caller requires one", () => {
		const ping = defineCommand({ name: "ping", description: "Pings.", category: "info", run: jest.fn() });
		const { options } = new PrefixInteraction(fakeMessage(), ping, []);

		expect(options.getSubcommand(false)).toBe("");
		expect(() => options.getSubcommand()).toThrow(UserFacingError);
	});

	it("does not treat the subcommand name as an option", () => {
		const input = new PrefixInteraction(fakeMessage(), welcome, ["remove"]);
		expect(input.options.getSubcommand()).toBe("remove");
	});

	it("does not throw while being constructed", () => {
		expect(() => new PrefixInteraction(fakeMessage(), welcome, [])).not.toThrow();
		expect(() => new PrefixInteraction(fakeMessage(), welcome, ["nope"])).not.toThrow();
	});
});

describe("replying to a message", () => {
	const ping = defineCommand({ name: "ping", description: "Pings.", category: "info", run: jest.fn() });

	it("drops the ephemeral flag, which a normal message cannot carry", async () => {
		const message = fakeMessage();
		const input = new PrefixInteraction(message, ping, []);

		await input.reply({ content: "Only for you.", flags: 64 });

		expect(message.reply).toHaveBeenCalledWith({ content: "Only for you.", failIfNotExists: false });
	});

	/** Stripping every flag took the V2 one too, so Discord refused every panel run with the prefix. */
	it("keeps the Components V2 flag, which a panel cannot be sent without", async () => {
		const message = fakeMessage();
		const input = new PrefixInteraction(message, ping, []);

		await input.reply({ components: [], flags: 64 | 32_768 });

		expect(message.reply).toHaveBeenCalledWith({ components: [], flags: 32_768, failIfNotExists: false });
	});

	/** A message cannot be private, so a private command run with the prefix cleans up after itself. */
	it("deletes a private command's reply and the message that ran it, and says when", async () => {
		const after = jest.fn();
		const deleted: string[] = [];
		const message = {
			...fakeMessage(),
			client: { timers: { after } },
			deletable: true,
			delete: jest.fn(() => {
				deleted.push("command");
				return Promise.resolve();
			}),
			reply: jest.fn((payload: Record<string, unknown>) =>
				Promise.resolve({
					id: "999",
					payload,
					edit: jest.fn(),
					delete: jest.fn(() => {
						deleted.push("reply");
						return Promise.resolve();
					}),
				}),
			),
		} as unknown as Message;
		const input = new PrefixInteraction(message, ping, []);

		input.tidyAway();
		await input.reply({ content: "Collected 500." });

		const sent = (message.reply as jest.Mock).mock.calls[0]?.[0] as { content: string };
		expect(sent.content).toMatch(/^Collected 500\.\n-# This message will be deleted <t:\d+:R>\.$/);
		expect(after).toHaveBeenCalledTimes(2);
		for (const [, waitMs] of after.mock.calls as [string, number][]) {
			expect(waitMs).toBeGreaterThan(19_000);
			expect(waitMs).toBeLessThanOrEqual(20_000);
		}

		await input.followUp({ content: "And 20 more." });
		expect(after).toHaveBeenCalledTimes(3);

		for (const [, , run] of after.mock.calls as [string, number, () => Promise<void>][]) await run();
		expect(deleted.sort()).toEqual(["command", "reply", "reply"]);
	});

	it("turns deferReply into a typing indicator", async () => {
		const message = fakeMessage();
		const input = new PrefixInteraction(message, ping, []);

		await input.deferReply();

		expect(input.deferred).toBe(true);
		expect((message.channel as unknown as { sendTyping: jest.Mock }).sendTyping).toHaveBeenCalled();
	});
});

describe("a value outside what the command declares", () => {
	const client = createMockClient();
	loadEverything(client);

	/** Nothing held the prefix to `min: 1`, so `t?lottery enter -1000` cost minus a thousand fees and paid the buyer. */
	it("refuses a negative ticket count before any money moves", () => {
		const lottery = client.commands.get("lottery")!;
		const input = new PrefixInteraction(fakeMessage(), lottery, ["enter", "-1000"]);

		expect(() => input.options.getInteger("tickets")).toThrow(/at least 1/);
		expect(new PrefixInteraction(fakeMessage(), lottery, ["enter", "3"]).options.getInteger("tickets")).toBe(3);
	});

	it("reads quoted spaces as an option left out", () => {
		const ban = client.commands.get("ban")!;
		const read = new PrefixInteraction(fakeMessage(), ban, [`<@${BOB}>`, "  "]).options;

		expect(read.getString("reason")).toBeNull();
		expect(() => read.getString("reason", true)).toThrow(/need to give me/);
	});

	/** A word an earlier option would take as typed, so the value under test lands on its own option. */
	const filler = (option: CommandOption): string[] => {
		if (option.choices?.length) return [String(option.choices[0]!.value)];
		const words: Record<CommandOption["type"], string[]> = {
			string: ["x"],
			integer: [String(option.min ?? Math.min(1, option.max ?? 1))],
			number: [String(option.min ?? Math.min(1, option.max ?? 1))],
			boolean: ["true"],
			user: [`<@${BOB}>`],
			channel: ["<#555555555555555555>"],
			role: ["<@&666666666666666666>"],
			attachment: [],
		};
		return words[option.type];
	};

	/** Discord holds a slash command to its declaration; every bounded option of every command is held here too. */
	it("refuses each bounded option just past its bound, and takes the bound itself", () => {
		const leaks: string[] = [];
		let checked = 0;

		for (const command of client.commands.values()) {
			const runs =
				subcommandsOf(command).length > 0
					? subcommandsOf(command).map((sub) => ({
							lead: [sub.name],
							options: sub.options ?? [],
							label: `${command.name} ${sub.name}`,
						}))
					: [{ lead: [], options: command.options ?? [], label: command.name }];

			for (const { lead, options, label } of runs) {
				options.forEach((option, index) => {
					const cases: [string, boolean][] = [];
					if (option.choices?.length) cases.push(["not-a-choice", false], [String(option.choices[0]!.value), true]);
					else if (option.type === "integer" || option.type === "number") {
						if (option.min !== undefined) cases.push([String(option.min - 1), false], [String(option.min), true]);
						if (option.max !== undefined) cases.push([String(option.max + 1), false], [String(option.max), true]);
					} else if (option.type === "string" && option.maxLength !== undefined) {
						cases.push(["a".repeat(option.maxLength + 1), false], ["a".repeat(option.maxLength), true]);
					}

					for (const [value, allowed] of cases) {
						checked++;
						const args = [...lead, ...options.slice(0, index).flatMap(filler), value];
						const { options: read } = new PrefixInteraction(fakeMessage(), command, args);
						const get = () => (option.type === "string" ? read.getString(option.name) : read.getNumber(option.name));
						let refused = false;
						try {
							get();
						} catch (error) {
							refused = error instanceof UserFacingError;
						}
						if (refused === allowed)
							leaks.push(`${label} --${option.name}=${value.slice(0, 12)} ${allowed ? "refused" : "taken"}`);
					}
				});
			}
		}

		expect(leaks).toEqual([]);
		expect(checked).toBeGreaterThan(60);
	});
});

/** The prefix took the member's roles alone, so a permission a channel takes away was still enough there. */
it("judges a prefix run's permissions in the channel it was typed in", () => {
	const inChannel = { has: () => false };
	const permissionsIn = jest.fn(() => inChannel);
	const channel = { isDMBased: () => false, sendTyping: jest.fn(() => Promise.resolve()) };
	const message = { ...fakeMessage(), member: { id: ALICE, permissionsIn }, channel } as unknown as Message;
	const command = defineCommand({ name: "clear", description: "Clears.", category: "moderation", run: jest.fn() });

	expect(new PrefixInteraction(message, command, []).memberPermissions).toBe(inChannel);
	expect(permissionsIn).toHaveBeenCalledWith(channel);

	// A webhook's message has no member, even in a server channel.
	const noMember = { ...fakeMessage(), member: null, channel } as unknown as Message;
	expect(new PrefixInteraction(noMember, command, []).memberPermissions).toBeNull();
});
