import {
	ChannelType,
	Collection,
	DiscordAPIError,
	type Guild,
	type PermissionResolvable,
	PermissionFlagsBits,
	PermissionsBitField,
	RESTJSONErrorCodes,
	SnowflakeUtil,
} from "discord.js";
import { HOUR_MS } from "@config/constants";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import {
	getHoneypot,
	saveHoneypot,
	setHoneypotWarning,
	type StoredHoneypot,
} from "@database/repositories/honeypotRepository";
import { applyHoneypot, repostHoneypotWarning } from "@lib/honeypot/honeypotActions.util";
import { readHoneypotOverview } from "@lib/honeypot/honeypotOverview.util";
import { placesOf } from "@lib/settings/featureStatus.util";
import { DEFAULT_HONEYPOT, DEFAULT_HONEYPOT_MESSAGE, type FeaturePlaces } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/honeypotRepository", () => ({
	getHoneypot: jest.fn(),
	saveHoneypot: jest.fn(),
	setHoneypotWarning: jest.fn(),
}));
jest.mock("@database/repositories/auditLogRepository", () => ({ getAuditLogConfig: jest.fn() }));
jest.mock("@lib/settings/featureStatus.util", () => ({ placesOf: jest.fn(() => Promise.resolve([])) }));

const TRAP = "400000000000000001";
const OTHER = "400000000000000002";
const ADMIN = "100000000000000001";
const ALL = new PermissionsBitField(PermissionsBitField.All);
const gone = new DiscordAPIError(
	{ code: RESTJSONErrorCodes.UnknownMessage, message: "Unknown Message" },
	RESTJSONErrorCodes.UnknownMessage,
	404,
	"PATCH",
	"",
	{},
);

interface Post {
	by: string;
	hoursAgo?: number;
	bot?: boolean;
}

function messagesOf(posts: Post[]) {
	return new Collection(
		posts.map((post, index) => [
			String(900 - index),
			{
				author: { id: post.by, bot: post.bot ?? false },
				system: false,
				webhookId: null,
				createdTimestamp: Date.now() - (post.hoursAgo ?? 1) * HOUR_MS,
			},
		]),
	);
}

function threadOf(posts: Post[], hoursAgo: number) {
	return {
		lastMessageId: String(SnowflakeUtil.generate({ timestamp: Date.now() - hoursAgo * HOUR_MS })),
		messages: { fetch: jest.fn(() => Promise.resolve(messagesOf(posts))) },
	};
}

function channelOf(id: string, guild: () => unknown, options: { type?: ChannelType; posts?: Post[] } = {}) {
	const messages = messagesOf(options.posts ?? []);
	return {
		id,
		type: options.type ?? ChannelType.GuildText,
		rawPosition: 0,
		get guild() {
			return guild();
		},
		isThread: () => false,
		isTextBased: () => true,
		threads: { cache: new Collection<string, ReturnType<typeof threadOf>>() },
		permissionsFor: jest.fn(() => ALL),
		send: jest.fn(() => Promise.resolve({ id: `posted-in-${id}` })),
		messages: {
			fetch: jest.fn((asked: unknown) => Promise.resolve(typeof asked === "string" ? {} : messages)),
			edit: jest.fn(() => Promise.resolve()),
			delete: jest.fn(() => Promise.resolve()),
		},
		toString: () => `<#${id}>`,
	};
}

/** Everybody who posted is a plain member, apart from the staff named, and `left` have gone. */
function world(options: { posts?: Post[]; staff?: string[]; left?: string[]; holds?: PermissionResolvable } = {}) {
	const at = (): unknown => guild;
	const trap = channelOf(TRAP, at, { posts: options.posts ?? [] });
	const other = channelOf(OTHER, at);
	const guild = {
		id: "900000000000000001",
		client: { featuresOff: new Set() },
		rulesChannelId: null as string | null,
		rulesChannel: null,
		systemChannel: null,
		channels: { cache: new Collection([trap, other].map((channel) => [channel.id, channel])) },
		roles: { everyone: {} },
		members: {
			me: { permissions: new PermissionsBitField(options.holds ?? PermissionsBitField.All) },
			fetch: jest.fn(({ user }: { user: string[] }) =>
				Promise.resolve(
					new Collection(
						user
							.filter((id) => options.left?.includes(id) !== true)
							.map((id) => [
								id,
								{
									permissions: new PermissionsBitField(
										options.staff?.includes(id) === true ? PermissionFlagsBits.BanMembers : [],
									),
								},
							]),
					),
				),
			),
		},
	};
	return { guild: guild as unknown as Guild, raw: guild, trap, other };
}

/** Holds what was last saved, as the database would. */
let stored: StoredHoneypot | null;

const ON: StoredHoneypot = {
	...DEFAULT_HONEYPOT,
	enabled: true,
	channelId: TRAP,
	warningChannelId: TRAP,
	warningMessageId: "old",
	caught: 0,
	lastCaughtAt: null,
};

beforeEach(() => {
	jest.clearAllMocks();
	stored = null;
	jest.mocked(placesOf).mockResolvedValue([]);
	jest.mocked(getHoneypot).mockImplementation(() => Promise.resolve(stored));
	jest.mocked(saveHoneypot).mockImplementation((_guildId, changes) => {
		stored = { ...ON, enabled: false, channelId: null, ...stored, ...changes };
		return Promise.resolve(stored);
	});
});

const COUNTING: FeaturePlaces = {
	key: "counting",
	label: "Counting",
	enabled: true,
	detail: null,
	reach: "channel",
	places: [{ channelId: TRAP, role: "listens" }],
};

const people = (...ids: string[]): Post[] => ids.map((by) => ({ by }));

describe("choosing the trap channel", () => {
	/** Everybody who talks in a trap is removed, so this refusal is what stands between a slip and an empty server. */
	it("refuses a channel people talk in, and says how many would be removed", async () => {
		const { guild } = world({ posts: people("1", "2", "3", "4", "4", "9"), staff: ["9"] });

		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).rejects.toThrow(/^4 members posted in <#4/);
		expect(saveHoneypot).not.toHaveBeenCalled();
	});

	it("counts whoever posted in its threads today, where the trap would catch them too", async () => {
		const { guild, trap } = world({ posts: people("1") });
		const quiet = threadOf(people("5", "6", "7"), 25);
		trap.threads.cache.set("1", threadOf(people("2", "3"), 1)).set("2", quiet);

		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).rejects.toThrow(/^3 members posted in/);
		expect(quiet.messages.fetch).not.toHaveBeenCalled();
	});

	/** Discord answers no request for more, so a channel this busy would be one the check never finished. */
	it("asks Discord about a hundred people at most", async () => {
		const { guild, raw } = world({ posts: people(...Array.from({ length: 130 }, (_, index) => String(index))) });

		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).rejects.toThrow("members posted in");
		expect(raw.members.fetch.mock.calls[0]?.[0].user).toHaveLength(100);
	});

	it("does not count staff, bots, people who left or messages from before today", async () => {
		const { guild } = world({
			posts: [...people("1", "2", "8", "9"), { by: "3", bot: true }, { by: "4", hoursAgo: 25 }],
			staff: ["9"],
			left: ["8"],
		});

		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).resolves.toMatchObject({ channelId: TRAP });
	});

	it("asks again as it is turned on, since people may have started talking there", async () => {
		stored = { ...ON, enabled: false };
		const { guild, trap } = world({ posts: people("1", "2", "3") });

		await expect(applyHoneypot(guild, { enabled: true }, ADMIN)).rejects.toThrow(/would be removed/);
		expect(trap.send).not.toHaveBeenCalled();
	});

	it("refuses the server's own channels, and one another feature works in", async () => {
		const { guild, raw } = world();
		raw.rulesChannelId = TRAP;
		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).rejects.toThrow(/this server's rules channel/);

		raw.rulesChannelId = null;
		jest.mocked(placesOf).mockResolvedValue([COUNTING]);
		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).rejects.toThrow(/^Counting already uses/);
	});

	/** With no history to read, a busy channel would look like an empty one. */
	it("refuses a voice channel, one that is gone, and one it cannot post in or read back", async () => {
		const { guild, raw, trap } = world();
		await expect(applyHoneypot(guild, { channelId: "400000000000000009" }, ADMIN)).rejects.toThrow(/deleted/);

		const blind = new PermissionsBitField([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
		trap.permissionsFor.mockReturnValue(blind);
		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).rejects.toThrow(/read message history/);

		raw.channels.cache.set(
			TRAP,
			channelOf(TRAP, () => raw, { type: ChannelType.GuildVoice }),
		);
		await expect(applyHoneypot(guild, { channelId: TRAP }, ADMIN)).rejects.toThrow(/not a text/);
	});
});

describe("turning it on and off", () => {
	it("needs a channel, and Ban Members", async () => {
		await expect(applyHoneypot(world().guild, { enabled: true }, ADMIN)).rejects.toThrow(/Pick a trap channel/);

		const { guild } = world({ holds: PermissionFlagsBits.SendMessages });
		await expect(applyHoneypot(guild, { enabled: true, channelId: TRAP }, ADMIN)).rejects.toThrow(/Ban Members/);
		expect(saveHoneypot).not.toHaveBeenCalled();
	});

	it("posts one warning however many turn it on at once, and takes it down when turned off", async () => {
		const { guild, trap } = world();
		stored = { ...ON, enabled: false, warningChannelId: null, warningMessageId: null };

		await Promise.all([1, 2].map(() => applyHoneypot(guild, { enabled: true }, ADMIN)));
		expect(trap.send).toHaveBeenCalledTimes(1);
		expect(stored?.warningMessageId).toBe(`posted-in-${TRAP}`);

		await applyHoneypot(guild, { enabled: false }, ADMIN);
		expect(trap.messages.delete).toHaveBeenCalledWith(`posted-in-${TRAP}`);
		expect(stored).toMatchObject({ enabled: false, warningChannelId: null, warningMessageId: null });
	});

	it("names a feature that has started using the channel, unless it is off or the honeypot itself", async () => {
		stored = ON;
		const { guild } = world();
		const usedBy = async (...features: FeaturePlaces[]) => {
			jest.mocked(placesOf).mockResolvedValueOnce(features);
			return (await readHoneypotOverview(guild)).usedBy;
		};

		expect(await usedBy({ ...COUNTING, key: "honeypot" }, COUNTING)).toEqual({ key: "counting", label: "Counting" });
		expect(await usedBy({ ...COUNTING, enabled: false })).toBeNull();
	});

	it("says a catch has no post only while the audit log is on without it", async () => {
		const { guild } = world();
		const noPost = async (enabledLogs: string[]) => {
			jest.mocked(getAuditLogConfig).mockResolvedValueOnce({ enabledLogs } as never);
			return (await readHoneypotOverview(guild)).catchHasNoPost;
		};

		expect(await noPost(["banAdd"])).toBe(true);
		for (const events of [["all"], ["honeypotCatch"], []]) expect(await noPost(events)).toBe(false);
	});

	it("turns off when its channel is taken away", async () => {
		stored = ON;

		await expect(applyHoneypot(world().guild, { channelId: null }, ADMIN)).resolves.toMatchObject({ enabled: false });
	});
});

describe("the warning", () => {
	it("is edited in place when reworded, blank putting the usual one back, and posted anew only when it is gone", async () => {
		stored = { ...ON, message: "Keep out" };
		const { guild, trap } = world();

		await applyHoneypot(guild, { message: "" }, ADMIN);
		expect(textOf(jest.mocked(trap.messages.edit).mock.calls.at(0)?.at(1) as never)).toContain(
			DEFAULT_HONEYPOT_MESSAGE,
		);
		expect(trap.send).not.toHaveBeenCalled();

		trap.messages.edit.mockRejectedValueOnce(gone);
		await applyHoneypot(guild, { message: "Stay away" }, ADMIN);
		expect(trap.send).toHaveBeenCalledTimes(1);
	});

	it("moves with the trap", async () => {
		stored = ON;
		const { guild, trap, other } = world();

		await applyHoneypot(guild, { channelId: OTHER }, ADMIN);

		expect(other.send).toHaveBeenCalledTimes(1);
		expect(trap.messages.delete).toHaveBeenCalledWith("old");
		expect(stored).toMatchObject({ warningChannelId: OTHER, warningMessageId: `posted-in-${OTHER}` });
	});

	/** A warning about a trap that was never saved would tell members to fear a channel that does nothing. */
	it("is taken back when the change cannot be saved, leaving the old one", async () => {
		stored = ON;
		const { guild, trap, other } = world();
		jest.mocked(saveHoneypot).mockRejectedValueOnce(new Error("away"));

		await expect(applyHoneypot(guild, { channelId: OTHER }, ADMIN)).rejects.toThrow("away");

		expect(other.messages.delete).toHaveBeenCalledWith(`posted-in-${OTHER}`);
		expect(trap.messages.delete).not.toHaveBeenCalled();
	});

	it("is posted again in place of the old one, and only while the trap is on", async () => {
		stored = ON;
		const { guild, trap } = world();

		await repostHoneypotWarning(guild);
		expect(trap.send).toHaveBeenCalledTimes(1);
		expect(setHoneypotWarning).toHaveBeenCalledWith(guild.id, {
			warningChannelId: TRAP,
			warningMessageId: `posted-in-${TRAP}`,
		});
		expect(trap.messages.delete).toHaveBeenCalledWith("old");

		stored = { ...ON, enabled: false };
		await expect(repostHoneypotWarning(guild)).rejects.toThrow(/is off/);
	});
});
