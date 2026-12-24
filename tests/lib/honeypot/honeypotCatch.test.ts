import {
	Collection,
	DiscordAPIError,
	type Message,
	type PermissionResolvable,
	PermissionFlagsBits,
	PermissionsBitField,
	RESTJSONErrorCodes,
} from "discord.js";
import { type TestifyClient } from "@core/client";
import { countHoneypotCatch, getHoneypot } from "@database/repositories/honeypotRepository";
import { createSoftban, finishSoftban } from "@database/repositories/moderationRepository";
import { watchHoneypot } from "@lib/honeypot/honeypotCatch.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { DEFAULT_HONEYPOT } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/honeypotRepository", () => ({
	getHoneypot: jest.fn(),
	countHoneypotCatch: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/moderationRepository", () => ({
	createSoftban: jest.fn(),
	finishSoftban: jest.fn(() => Promise.resolve()),
}));
jest.mock("@lib/moderation/caseActions.util", () => ({ recordCase: jest.fn(() => Promise.resolve(null)) }));

const TRAP = "400000000000000001";
const LANDING = "400000000000000002";
const BOT = { id: "200000000000000001", username: "Testify" };

const refusal = (code: number): DiscordAPIError =>
	new DiscordAPIError({ code, message: "No" }, code, 403, "PUT", "", {});

let person = 0;

/** Each world has somebody new in it, since what is logged about one person is not logged again. */
function world(options: { holds?: PermissionResolvable; bannable?: boolean } = {}) {
	person += 1;
	const steps: string[] = [];
	const did =
		<T>(step: string, answer: T) =>
		(): Promise<T> => {
			steps.push(step);
			return Promise.resolve(answer);
		};

	const member = {
		bannable: options.bannable ?? true,
		permissions: new PermissionsBitField(options.holds ?? []),
	};
	const invite = { url: "https://discord.gg/back", expiresAt: new Date(), delete: jest.fn(() => Promise.resolve()) };
	const note = { delete: jest.fn(() => Promise.resolve()) };
	const seen = { permissionsFor: () => new PermissionsBitField(PermissionsBitField.All) };
	const guild = {
		id: "900000000000000001",
		name: "Kitchen",
		rulesChannel: { id: LANDING, ...seen },
		systemChannel: null,
		roles: { everyone: {} },
		channels: { cache: new Collection([[TRAP, { id: TRAP, name: "trap", ...seen }]]) },
		members: {
			me: {},
			fetch: jest.fn(() => Promise.resolve(member)),
			ban: jest.fn(did("ban", undefined)),
		},
		bans: {
			fetch: jest.fn(() => Promise.reject(refusal(RESTJSONErrorCodes.UnknownBan))),
			remove: jest.fn(did("unban", undefined)),
		},
		invites: { create: jest.fn(did("invite", invite)) },
	};
	const author = {
		id: String(100000000000000000n + BigInt(person)),
		username: "mallory",
		bot: false,
		send: jest.fn(did("message", note)),
	};
	jest.mocked(createSoftban).mockImplementation(did("record", {} as never));
	jest.mocked(finishSoftban).mockImplementation(did("close", undefined));

	const post = (more: Record<string, unknown> = {}) => ({
		inGuild: () => true,
		guild,
		author,
		member,
		client: { user: BOT },
		webhookId: null,
		system: false,
		channel: { id: TRAP, isThread: () => false },
		delete: jest.fn(() => Promise.resolve()),
		...more,
	});
	const client = {
		user: BOT,
		shardlens: { track: jest.fn() },
		logger: { warn: jest.fn(), error: jest.fn() },
	};
	const watch = (message: unknown) => watchHoneypot(message as Message, client as unknown as TestifyClient);
	return { steps, guild, member, author, invite, note, client, post, watch };
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getHoneypot).mockResolvedValue({
		...DEFAULT_HONEYPOT,
		enabled: true,
		channelId: TRAP,
		warningChannelId: null,
		warningMessageId: null,
		caught: 0,
		lastCaughtAt: null,
	});
});

describe("a message in the trap", () => {
	/** They cannot be messaged once they are out, and a ban with no record would have nothing to lift it after a crash. */
	it("tells its author, then bans and unbans them, with the softban recorded in between", async () => {
		const { steps, guild, author, client, post, watch } = world();

		await expect(watch(post())).resolves.toBe(true);

		expect(steps).toEqual(["invite", "message", "record", "ban", "unban", "close"]);
		expect(guild.invites.create).toHaveBeenCalledWith(
			LANDING,
			expect.objectContaining({ maxUses: 1, maxAge: 604_800, unique: true }),
		);
		expect(guild.members.ban).toHaveBeenCalledWith(
			author.id,
			expect.objectContaining({ deleteMessageSeconds: 86_400 }),
		);
		expect(recordCase).toHaveBeenCalledWith(
			guild,
			expect.objectContaining({ action: "softban", moderator: { id: BOT.id, name: BOT.username } }),
		);
		expect(countHoneypotCatch).toHaveBeenCalledWith(guild.id);
		expect(client.shardlens.track).toHaveBeenCalledWith("honeypot_catch", {}, expect.anything());
	});

	it("sends a note with the way back that pings nobody", async () => {
		const { author, post, watch } = world();

		await watch(post());

		const sent = jest.mocked(author.send).mock.calls.at(0)?.at(0) as never;
		expect(textOf(sent)).toMatch(/removed from Kitchen[^]*#trap[^]*discord\.gg\/back[^]*Change your password/);
		expect(sent).toMatchObject({ allowedMentions: { parse: [] } });
	});

	it("removes somebody once, however many messages they send at once", async () => {
		const { guild, post, watch } = world();

		await expect(Promise.all([1, 2, 3, 4, 5].map(() => watch(post())))).resolves.toEqual(Array(5).fill(true));

		expect(guild.members.ban).toHaveBeenCalledTimes(1);
		expect(countHoneypotCatch).toHaveBeenCalledTimes(1);
	});

	it("counts one in a thread of the trap", async () => {
		const { guild, post, watch } = world();

		await watch(post({ channel: { id: "400000000000000008", isThread: () => true, parentId: TRAP } }));

		expect(guild.members.ban).toHaveBeenCalledTimes(1);
	});

	it.each<[string, Record<string, unknown>, PermissionResolvable]>([
		["a bot", { author: { id: "1", bot: true } }, []],
		["a webhook", { webhookId: "1" }, []],
		["Discord itself", { system: true }, []],
		["a moderator", {}, PermissionFlagsBits.ModerateMembers],
		["somebody with a stronger permission than the one chosen", {}, PermissionFlagsBits.ManageGuild],
		["somebody in another channel", { channel: { id: LANDING, isThread: () => false } }, []],
	])("leaves %s alone, and the message to the other handlers", async (_who, more, holds) => {
		const { steps, post, watch } = world({ holds });

		await expect(watch(post(more))).resolves.toBe(false);

		expect(steps).toEqual([]);
	});

	it("still removes somebody whose permission is weaker than the one chosen", async () => {
		const { guild, post, watch } = world({ holds: PermissionFlagsBits.ManageMessages });

		await watch(post());

		expect(guild.members.ban).toHaveBeenCalled();
	});

	/** A late message puts its author back in the cache, so only Discord knows they have gone. */
	it("does nothing about somebody who has already left", async () => {
		const { steps, guild, client, post, watch } = world();
		guild.members.fetch.mockRejectedValue(refusal(RESTJSONErrorCodes.UnknownMember));

		await expect(watch(post())).resolves.toBe(true);

		expect(steps).toEqual([]);
		expect(client.logger.error).not.toHaveBeenCalled();
	});
});

describe("when something is in the way", () => {
	it("deletes every message of somebody it cannot ban, tells them nothing, and logs them once", async () => {
		const { steps, client, post, watch } = world({ bannable: false });
		const posts = [post(), post()];

		for (const message of posts) await expect(watch(message)).resolves.toBe(true);

		for (const message of posts) expect(message.delete).toHaveBeenCalled();
		expect(steps).toEqual([]);
		expect(client.logger.warn).toHaveBeenCalledTimes(1);
	});

	it("takes back the invite, the note and the record when Discord refuses the ban", async () => {
		const { guild, invite, note, client, post, watch } = world();
		guild.members.ban.mockRejectedValue(refusal(RESTJSONErrorCodes.MissingPermissions));
		const message = post();

		await expect(watch(message)).resolves.toBe(true);

		for (const undone of [invite.delete, note.delete, message.delete, finishSoftban]) expect(undone).toHaveBeenCalled();
		expect(guild.bans.remove).not.toHaveBeenCalled();
		expect(recordCase).not.toHaveBeenCalled();
		expect(client.logger.error).toHaveBeenCalledTimes(1);
	});

	/** Unbanning them would lift a ban a moderator had just given. */
	it("leaves somebody a moderator banned first as they are", async () => {
		const { guild, invite, post, watch } = world();
		guild.bans.fetch.mockResolvedValue({} as never);

		await watch(post());

		expect(guild.members.ban).not.toHaveBeenCalled();
		expect(guild.bans.remove).not.toHaveBeenCalled();
		expect(invite.delete).toHaveBeenCalled();
	});

	it("leaves the record open for the softban job when the ban cannot be lifted, and says so in the case", async () => {
		const { guild, post, watch } = world();
		guild.bans.remove.mockRejectedValue(refusal(RESTJSONErrorCodes.MissingPermissions));

		await watch(post());

		expect(finishSoftban).not.toHaveBeenCalled();
		expect(recordCase).toHaveBeenCalledWith(
			guild,
			expect.objectContaining({ reason: expect.stringContaining("could not be lifted") }),
		);
	});

	it("carries on when they cannot be messaged, dropping the invite nobody has", async () => {
		const { guild, author, invite, post, watch } = world();
		author.send.mockRejectedValue(refusal(RESTJSONErrorCodes.CannotSendMessagesToThisUser));

		await watch(post());

		expect(guild.members.ban).toHaveBeenCalled();
		expect(invite.delete).toHaveBeenCalled();
		expect(recordCase).toHaveBeenCalledWith(
			guild,
			expect.objectContaining({ reason: expect.stringContaining("could not be messaged") }),
		);
	});

	it("tells them to ask for an invite when it can make none", async () => {
		const { guild, author, post, watch } = world();
		guild.invites.create.mockRejectedValue(refusal(RESTJSONErrorCodes.MissingPermissions));

		await watch(post());

		expect(textOf(jest.mocked(author.send).mock.calls.at(0)?.at(0) as never)).toContain("ask somebody in the server");
		expect(guild.members.ban).toHaveBeenCalled();
	});
});
