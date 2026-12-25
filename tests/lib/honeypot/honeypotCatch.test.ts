import {
	Collection,
	DiscordAPIError,
	type Message,
	type PermissionResolvable,
	PermissionFlagsBits,
	PermissionsBitField,
	RESTJSONErrorCodes,
	SnowflakeUtil,
} from "discord.js";
import { type TestifyClient } from "@core/client";
import { countHoneypotCatch, getHoneypot } from "@database/repositories/honeypotRepository";
import { createSoftban, finishSoftban } from "@database/repositories/moderationRepository";
import { watchHoneypot } from "@lib/honeypot/honeypotCatch.util";
import { expectCatch, expectWayBack } from "@lib/moderation/auditCatches.util";
import { writeAuditLog } from "@lib/moderation/auditLog.util";
import { auditPost } from "@lib/moderation/auditPost.util";
import { banInOrder } from "@lib/moderation/bans.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { placesOf } from "@lib/settings/featureStatus.util";
import { DEFAULT_HONEYPOT, type FeaturePlaces } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/honeypotRepository", () => ({
	getHoneypot: jest.fn(),
	countHoneypotCatch: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/moderationRepository", () => ({
	createSoftban: jest.fn(),
	finishSoftban: jest.fn(() => Promise.resolve()),
}));
jest.mock("@lib/moderation/auditCatches.util", () => ({ expectCatch: jest.fn(), expectWayBack: jest.fn() }));
jest.mock("@lib/moderation/auditLog.util", () => ({ writeAuditLog: jest.fn(() => Promise.resolve()) }));
jest.mock("@lib/settings/featureStatus.util", () => ({ placesOf: jest.fn() }));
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
		joinedTimestamp: 1,
	};
	const invite = { url: "https://discord.gg/back", expiresAt: new Date(), delete: jest.fn(() => Promise.resolve()) };
	const note = { delete: jest.fn(() => Promise.resolve()) };
	const seen = { permissionsFor: () => new PermissionsBitField(PermissionsBitField.All) };
	/** The ban on them as Discord has it, which is what a lookup answers. */
	let banned: { reason: string | null } | null = null;
	const guild = {
		id: "900000000000000001",
		client: { featuresOff: new Set() },
		name: "Kitchen",
		rulesChannel: { id: LANDING, ...seen },
		systemChannel: null,
		roles: { everyone: {} },
		channels: { cache: new Collection([[TRAP, { id: TRAP, name: "trap", ...seen }]]) },
		members: {
			me: {},
			fetch: jest.fn(() => Promise.resolve(member)),
			ban: jest.fn((_id: string, { reason }: { reason: string }) => {
				steps.push("ban");
				banned ??= { reason };
				return Promise.resolve();
			}),
		},
		bans: {
			fetch: jest.fn(() =>
				banned === null ? Promise.reject(refusal(RESTJSONErrorCodes.UnknownBan)) : Promise.resolve(banned),
			),
			remove: jest.fn(() => {
				steps.push("unban");
				banned = null;
				return Promise.resolve();
			}),
		},
		invites: { create: jest.fn(did("invite", invite)) },
	};
	const author = {
		id: String(100000000000000000n + BigInt(person)),
		username: "mallory",
		bot: false,
		displayAvatarURL: () => "https://cdn.discordapp.com/a.png",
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
		createdTimestamp: 2,
		channel: { id: TRAP, isThread: () => false },
		channelId: TRAP,
		content: "Free nitro",
		attachments: new Collection(),
		stickers: new Collection(),
		messageSnapshots: new Collection(),
		delete: jest.fn(() => Promise.resolve()),
		...more,
	});
	const client = {
		user: BOT,
		shardlens: { track: jest.fn() },
		logger: { warn: jest.fn(), error: jest.fn() },
	};
	const watch = (message: unknown) => watchHoneypot(message as Message, client as unknown as TestifyClient);
	const banByHand = () => {
		banned = { reason: "By hand" };
	};
	const banWithNoAnswer = () => {
		guild.members.ban.mockImplementationOnce((_id, { reason }) => {
			banned = { reason };
			return Promise.reject(new Error("This operation was aborted"));
		});
	};
	return { steps, guild, member, author, invite, note, client, post, watch, banByHand, banWithNoAnswer };
}

const TRAP_SET = {
	...DEFAULT_HONEYPOT,
	enabled: true,
	channelId: TRAP,
	warningChannelId: null,
	warningMessageId: null,
	caught: 0,
	lastCaughtAt: null,
};

const COUNTING_THERE: FeaturePlaces[] = [
	{
		key: "counting",
		label: "Counting",
		enabled: true,
		detail: null,
		reach: "channel",
		places: [{ channelId: TRAP, role: "listens" }],
	},
];

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getHoneypot).mockResolvedValue(TRAP_SET);
	jest.mocked(placesOf).mockResolvedValue([]);
});

describe("a message in the trap", () => {
	it("is told to the audit log before the ban, and in one post after it", async () => {
		const { steps, guild, author, invite, client, post, watch } = world();
		jest.mocked(expectCatch).mockImplementationOnce(() => steps.push("expect"));

		await watch(post());

		expect(steps.indexOf("expect")).toBeLessThan(steps.indexOf("ban"));
		expect(await jest.mocked(expectWayBack).mock.calls[0]![1]).toBe(invite);
		const [guildId, userId, wentThrough] = jest.mocked(expectCatch).mock.calls[0]!;
		expect([guildId, userId, await wentThrough]).toEqual([guild.id, author.id, true]);
		expect(writeAuditLog).toHaveBeenCalledTimes(1);
		const entry = jest.mocked(writeAuditLog).mock.calls[0]![2]!;
		expect(entry).toMatchObject({ event: "honeypotCatch", screen: "/honeypot", person: { id: author.id, is: "gone" } });
		expect(textOf(auditPost(entry, { at: 0, act: null, screenUrl: null }))).toMatch(/invite back[^]*Free nitro/);
		expect(client.logger.error).not.toHaveBeenCalled();
	});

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

	it("catches somebody who is back and posting before their first case is written, but not for an old message", async () => {
		const { guild, member, post, watch } = world();
		let written = (): void => undefined;
		jest.mocked(recordCase).mockReturnValueOnce(
			new Promise((resolve) => {
				written = () => {
					resolve(null);
				};
			}),
		);
		const first = watch(post());
		while (jest.mocked(recordCase).mock.calls.length === 0) await new Promise((resolve) => setImmediate(resolve));
		member.joinedTimestamp = 10;

		await watch(post());
		expect(guild.members.ban).toHaveBeenCalledTimes(1);
		await watch(post({ createdTimestamp: 11 }));
		expect(guild.members.ban).toHaveBeenCalledTimes(2);

		written();
		await first;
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

	it("leaves alone what was posted before the warning went up", async () => {
		const warnedAt = Date.now();
		const warningMessageId = String(SnowflakeUtil.generate({ timestamp: warnedAt }));
		jest.mocked(getHoneypot).mockResolvedValue({ ...TRAP_SET, warningChannelId: TRAP, warningMessageId });
		const { guild, post, watch } = world();

		expect(await watch(post({ createdTimestamp: warnedAt - 1 }))).toBe(false);
		expect(guild.members.ban).not.toHaveBeenCalled();
		expect(await watch(post({ createdTimestamp: warnedAt + 1 }))).toBe(true);
		expect(guild.members.ban).toHaveBeenCalledTimes(1);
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
		guild.members.ban.mockRejectedValueOnce(refusal(RESTJSONErrorCodes.MissingPermissions));
		const message = post();

		await expect(watch(message)).resolves.toBe(true);

		for (const undone of [invite.delete, note.delete, message.delete, finishSoftban]) expect(undone).toHaveBeenCalled();
		expect(guild.bans.remove).not.toHaveBeenCalled();
		expect(recordCase).not.toHaveBeenCalled();
		expect(writeAuditLog).not.toHaveBeenCalled();
		await expect(jest.mocked(expectCatch).mock.calls[0]![2]).resolves.toBe(false);
		expect(client.logger.error).toHaveBeenCalledTimes(1);
	});

	it("carries on when the ban landed and only Discord's answer was lost", async () => {
		const { guild, note, post, watch, banWithNoAnswer } = world();
		banWithNoAnswer();

		await watch(post());

		expect(guild.bans.remove).toHaveBeenCalledTimes(1);
		expect(note.delete).not.toHaveBeenCalled();
		expect(recordCase).toHaveBeenCalledTimes(1);
	});

	it("leaves the record open for the softban job when Discord never says whether it banned them", async () => {
		const { guild, post, watch, banWithNoAnswer } = world();
		banWithNoAnswer();
		guild.bans.fetch
			.mockRejectedValueOnce(refusal(RESTJSONErrorCodes.UnknownBan))
			.mockRejectedValueOnce(new Error("This operation was aborted"));

		await watch(post());

		expect(createSoftban).toHaveBeenCalled();
		expect(finishSoftban).not.toHaveBeenCalled();
	});

	it("leaves a moderator's ban standing, and takes back the note and the invite", async () => {
		for (const when of ["before", "during"] as const) {
			const { guild, author, invite, note, post, watch, banByHand } = world();
			if (when === "before") {
				author.send.mockImplementationOnce(() => {
					banByHand();
					return Promise.resolve(note);
				});
			} else {
				jest.mocked(createSoftban).mockImplementationOnce(() => {
					banByHand();
					return Promise.resolve({} as never);
				});
			}

			await watch(post());

			expect(guild.members.ban).toHaveBeenCalledTimes(when === "before" ? 0 : 1);
			expect(guild.bans.remove).not.toHaveBeenCalled();
			for (const undone of [invite.delete, note.delete]) expect(undone).toHaveBeenCalled();
		}
		expect(writeAuditLog).not.toHaveBeenCalled();
		await expect(jest.mocked(expectCatch).mock.calls[0]![2]).resolves.toBe(false);
		expect(finishSoftban).toHaveBeenCalledTimes(1);
		expect(countHoneypotCatch).not.toHaveBeenCalled();
	});

	it("bans nobody when Discord will not say whether they are banned already", async () => {
		const { guild, invite, note, post, watch } = world();
		guild.bans.fetch.mockRejectedValue(refusal(RESTJSONErrorCodes.GeneralError));

		await watch(post());

		expect(guild.members.ban).not.toHaveBeenCalled();
		for (const undone of [invite.delete, note.delete]) expect(undone).toHaveBeenCalled();
	});

	it("waits for a ban a command is giving the same person", async () => {
		const { guild, author, post, watch, banByHand } = world();
		const command = banInOrder(guild.id, author.id, async () => {
			await new Promise((resolve) => setImmediate(resolve));
			banByHand();
		});

		await Promise.all([command, watch(post())]);

		expect(guild.members.ban).not.toHaveBeenCalled();
	});

	it("leaves everybody alone while another feature uses the channel, and lets that feature have the message", async () => {
		jest.mocked(placesOf).mockResolvedValue(COUNTING_THERE);

		for (const bannable of [true, false]) {
			const { steps, post, watch } = world({ bannable });
			const message = post();

			expect(await watch(message)).toBe(false);
			expect(steps).toEqual([]);
			expect(message.delete).not.toHaveBeenCalled();
		}
	});

	it.each([
		["the trap is turned off", () => jest.mocked(getHoneypot).mockResolvedValue({ ...TRAP_SET, enabled: false })],
		["another feature is pointed at it", () => jest.mocked(placesOf).mockResolvedValue(COUNTING_THERE)],
	])("lets somebody stay when %s while they are being messaged", async (_change, change) => {
		const { guild, author, note, post, watch } = world();
		author.send.mockImplementationOnce(() => {
			change();
			return Promise.resolve(note);
		});

		const message = post();
		await watch(message);

		expect(guild.members.ban).not.toHaveBeenCalled();
		expect(note.delete).toHaveBeenCalled();
		for (const untouched of [message.delete, createSoftban]) expect(untouched).not.toHaveBeenCalled();
	});

	it("says what failed when somebody is out but not counted", async () => {
		const { client, post, watch } = world();
		jest.mocked(countHoneypotCatch).mockRejectedValueOnce(new Error("no"));

		await watch(post());

		expect(client.logger.error).toHaveBeenCalledTimes(1);
		expect(client.logger.error).toHaveBeenCalledWith(
			expect.anything(),
			expect.stringContaining("add them to the count"),
		);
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
