import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { claimExpiredSoftban, finishSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { processExpiredSoftbans } from "@jobs/softbanExpiry.util";
import { tellSoftbanStuck } from "@lib/moderation/softbanStuck.util";
import { BOT_ID, createMockClient, GUILD_ID, mockCollection, USER_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/moderationRepository", () => ({
	claimExpiredSoftban: jest.fn(),
	finishSoftban: jest.fn(() => Promise.resolve()),
	getActiveSoftban: jest.fn(),
}));

jest.mock("@lib/moderation/softbanStuck.util", () => ({ tellSoftbanStuck: jest.fn(() => Promise.resolve()) }));

const claimed = jest.mocked(claimExpiredSoftban);
const finished = jest.mocked(finishSoftban);

const softban = {
	guildId: GUILD_ID,
	userId: USER_ID,
	moderatorId: "100000000000000001",
	reason: "Spam",
	expiresAt: new Date("2026-11-20T00:00:00.000Z"),
	isActive: true,
	deleteMessageSeconds: 0,
	createdAt: new Date(),
	updatedAt: new Date(),
};

function discordError(code: number): DiscordAPIError {
	return new DiscordAPIError({ message: "refused", code }, code, 403, "DELETE", "u", {});
}

async function expire(unban: jest.Mock, entry = softban, reason: string | null = null): Promise<jest.Mock> {
	const warn = jest.fn();
	claimed.mockReset();
	claimed.mockResolvedValueOnce(entry).mockResolvedValue(null);
	const guild = { id: GUILD_ID, bans: { remove: unban, fetch: jest.fn(() => Promise.resolve({ reason })) } };
	await processExpiredSoftbans(
		createMockClient({
			guilds: { cache: mockCollection([[GUILD_ID, guild]]) },
			logger: { info: jest.fn(), warn },
		} as never),
	);
	return warn;
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getActiveSoftban).mockResolvedValue(softban);
});

describe("lifting expired softbans", () => {
	/** It is tried every ten minutes for as long as Discord refuses, and each try was a line. */
	it("leaves one Discord refused active, to be tried again later, and tells a moderator and the log once", async () => {
		const refused = jest.fn(() => Promise.reject(discordError(RESTJSONErrorCodes.MissingPermissions)));
		expect(await expire(refused)).toHaveBeenCalledTimes(1);
		expect(await expire(refused)).not.toHaveBeenCalled();

		expect(claimed.mock.calls[0]?.[0].getTime()).toBeGreaterThan(Date.now());
		expect(finished).not.toHaveBeenCalled();
		expect(tellSoftbanStuck).toHaveBeenCalledTimes(2);
	});

	/** A reason Discord refuses as too long would be refused again every ten minutes, so the member stayed banned. */
	it("fits the reason it gives Discord within 512 characters", async () => {
		const unban = jest.fn(() => Promise.resolve());
		claimed.mockReset();
		claimed.mockResolvedValueOnce({ ...softban, reason: "x".repeat(500) }).mockResolvedValue(null);
		const guild = { id: GUILD_ID, bans: { remove: unban } };
		await processExpiredSoftbans(createMockClient({ guilds: { cache: mockCollection([[GUILD_ID, guild]]) } } as never));

		const sent = (unban.mock.calls[0] as unknown as [string, string] | undefined)?.[1] ?? "";
		expect([sent.length > 0, sent.length <= 512]).toEqual([true, true]);
	});

	it("lets one go that was already lifted, or that it lifted", async () => {
		await expire(jest.fn(() => Promise.reject(discordError(RESTJSONErrorCodes.UnknownBan))));
		await expire(jest.fn(() => Promise.resolve()));

		expect(finished).toHaveBeenCalledTimes(2);
		expect(tellSoftbanStuck).not.toHaveBeenCalled();
	});

	it("leaves a ban that a command changed after this softban ran out", async () => {
		const unban = jest.fn(() => Promise.resolve());
		jest.mocked(getActiveSoftban).mockResolvedValue(null);
		await expire(unban);
		jest.mocked(getActiveSoftban).mockResolvedValue({ ...softban, expiresAt: new Date("2027-01-01T00:00:00.000Z") });
		await expire(unban);

		expect(unban).not.toHaveBeenCalled();
	});

	/** The bot can stop between recording a honeypot's softban and giving it, and a moderator can ban them meanwhile. */
	it("lifts a ban of the honeypot's own, and never a moderator's in its place", async () => {
		const theirs = { ...softban, moderatorId: BOT_ID };
		jest.mocked(getActiveSoftban).mockResolvedValue(theirs);
		const unban = jest.fn(() => Promise.resolve());

		await expire(unban, theirs, "Caught by the honeypot: posted in #trap.");
		expect(unban).toHaveBeenCalledTimes(1);
		await expire(unban, theirs, "mod: bad");
		expect(unban).toHaveBeenCalledTimes(1);
		expect(finished).toHaveBeenCalledTimes(2);
	});
});
