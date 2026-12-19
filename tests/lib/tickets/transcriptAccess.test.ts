import { Collection, type Client, type Guild, type GuildMember, PermissionFlagsBits } from "discord.js";
import {
	deleteTranscript,
	getTranscript,
	listTranscripts,
	type TranscriptRecord,
} from "@database/repositories/ticketRepository";
import { readPostedTranscript } from "@lib/tickets/transcript.util";
import {
	deleteTranscriptFor,
	lookUpTranscript,
	mayDeleteTranscript,
	mayReadTranscript,
	readTranscriptList,
} from "@lib/tickets/transcriptAccess.util";

jest.mock("@database/repositories/ticketRepository", () => ({
	listTranscripts: jest.fn(),
	getTranscript: jest.fn(),
	deleteTranscript: jest.fn(() => Promise.resolve()),
}));
jest.mock("@lib/tickets/transcript.util", () => ({
	readPostedTranscript: jest.fn(() => Promise.resolve({ found: false, reason: "gone" })),
}));

const GUILD = "900000000000000001";
const BOT = "200000000000000001";
const STAFF_LOGS = "400000000000000002";
const ADMIN_LOGS = "400000000000000003";

/** A member holding exactly these permissions in each channel. */
function member(perChannel: Record<string, bigint[]>): GuildMember {
	return { id: "100000000000000005", perChannel } as unknown as GuildMember;
}

const staff = member({ [STAFF_LOGS]: [PermissionFlagsBits.ViewChannel] });
const moderator = member({
	[STAFF_LOGS]: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageMessages],
	[ADMIN_LOGS]: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageMessages],
});
const stranger = member({});

const post = { author: { id: BOT }, delete: jest.fn(() => Promise.resolve()) };

function channel(id: string, name: string) {
	return {
		id,
		name,
		isTextBased: () => true,
		messages: { fetch: jest.fn(() => Promise.resolve(post)) },
		permissionsFor: (reader: { perChannel: Record<string, bigint[]> }) => ({
			has: (flag: bigint) => (reader.perChannel[id] ?? []).includes(flag),
		}),
	};
}

const channels = new Collection([
	[STAFF_LOGS, channel(STAFF_LOGS, "staff-logs")],
	[ADMIN_LOGS, channel(ADMIN_LOGS, "admin-logs")],
]);
const guild = { id: GUILD, channels: { cache: channels } } as unknown as Guild;
const client = { user: { id: BOT } } as unknown as Client;

function record(overrides: Partial<TranscriptRecord> = {}): TranscriptRecord {
	return {
		id: "65f0a1b2c3d4e5f6a7b8c9d0",
		guildId: GUILD,
		ticketId: "0007",
		ownerId: "100000000000000002",
		ownerName: "kate",
		claimedById: null,
		claimedByName: null,
		closedById: "100000000000000001",
		closedByName: "sam",
		channelId: STAFF_LOGS,
		messageId: "500000000000000099",
		messageCount: 3,
		closedAt: new Date("2026-10-25T11:30:00.000Z"),
		expiresAt: new Date("2027-01-23T11:30:00.000Z"),
		createdAt: new Date("2026-10-25T11:30:00.000Z"),
		updatedAt: new Date("2026-10-25T11:30:00.000Z"),
		...overrides,
	};
}

beforeEach(() => jest.clearAllMocks());

describe("who may read and delete a transcript", () => {
	/** Discord shows the post to whoever can see its channel, so the dashboard reaches no further. */
	it("lets whoever can see the transcript channel read it, and nobody else", () => {
		expect(mayReadTranscript(guild, record(), staff)).toBe(true);
		expect(mayReadTranscript(guild, record(), stranger)).toBe(false);
		expect(mayReadTranscript(guild, record({ channelId: ADMIN_LOGS }), staff)).toBe(false);
		expect(mayReadTranscript(guild, record({ channelId: "400000000000000999" }), moderator)).toBe(false);
	});

	it("asks Manage Messages in that channel to delete one, as deleting the post in Discord would", () => {
		expect(mayDeleteTranscript(guild, record(), staff)).toBe(false);
		expect(mayDeleteTranscript(guild, record(), moderator)).toBe(true);
	});

	it("lets a bot owner, who need not be a member, read and delete any", () => {
		expect(mayReadTranscript(guild, record({ channelId: ADMIN_LOGS }), undefined)).toBe(true);
		expect(mayDeleteTranscript(guild, record({ channelId: ADMIN_LOGS }), undefined)).toBe(true);
	});
});

describe("readTranscriptList", () => {
	it("lists only what the reader could find in Discord, and counts the rest", async () => {
		jest
			.mocked(listTranscripts)
			.mockResolvedValue([record(), record({ id: "65f0a1b2c3d4e5f6a7b8c9d1", channelId: ADMIN_LOGS })]);

		const list = await readTranscriptList(guild, staff);

		expect(list.transcripts.map((summary) => summary.channelName)).toEqual(["staff-logs"]);
		expect(list.hidden).toBe(1);
	});
});

describe("lookUpTranscript", () => {
	/** A reader who cannot see the channel must not learn the transcript exists, let alone what it says. */
	it("answers missing for one the reader cannot see, without downloading it", async () => {
		jest.mocked(getTranscript).mockResolvedValue(record({ channelId: ADMIN_LOGS }));

		await expect(lookUpTranscript(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", staff)).resolves.toEqual({
			status: "missing",
		});
		expect(readPostedTranscript).not.toHaveBeenCalled();
	});

	it("looks it up in this server only", async () => {
		jest.mocked(getTranscript).mockResolvedValue(null);

		await lookUpTranscript(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", moderator);

		expect(getTranscript).toHaveBeenCalledWith(GUILD, "65f0a1b2c3d4e5f6a7b8c9d0");
	});

	it("says whether the reader may delete what they are reading", async () => {
		jest.mocked(getTranscript).mockResolvedValue(record());

		const asStaff = await lookUpTranscript(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", staff);
		const asModerator = await lookUpTranscript(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", moderator);

		expect([asStaff, asModerator].map((lookup) => lookup.status === "read" && lookup.canDelete)).toEqual([false, true]);
	});
});

describe("deleteTranscriptFor", () => {
	it("refuses a reader without Manage Messages, and touches nothing", async () => {
		jest.mocked(getTranscript).mockResolvedValue(record());

		await expect(deleteTranscriptFor(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", staff)).resolves.toBe("refused");
		expect(post.delete).not.toHaveBeenCalled();
		expect(deleteTranscript).not.toHaveBeenCalled();
	});

	it("answers missing for one the reader cannot see, rather than refused", async () => {
		jest.mocked(getTranscript).mockResolvedValue(record({ channelId: ADMIN_LOGS }));

		await expect(deleteTranscriptFor(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", staff)).resolves.toBe("missing");
		expect(deleteTranscript).not.toHaveBeenCalled();
	});

	/** The words are in the post, so forgetting the record alone would leave them readable in Discord. */
	it("takes the post down in Discord as well as the record", async () => {
		jest.mocked(getTranscript).mockResolvedValue(record());

		await expect(deleteTranscriptFor(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", moderator)).resolves.toBe("deleted");
		expect(post.delete).toHaveBeenCalled();
		expect(deleteTranscript).toHaveBeenCalledWith(GUILD, "65f0a1b2c3d4e5f6a7b8c9d0");
	});

	it("never deletes a post the bot did not make", async () => {
		jest.mocked(getTranscript).mockResolvedValue(record());
		const theirs = { author: { id: "100000000000000002" }, delete: jest.fn(() => Promise.resolve()) };
		jest.mocked(channels.get(STAFF_LOGS)!.messages.fetch).mockResolvedValueOnce(theirs);

		await deleteTranscriptFor(client, guild, "65f0a1b2c3d4e5f6a7b8c9d0", moderator);

		expect(theirs.delete).not.toHaveBeenCalled();
	});
});
