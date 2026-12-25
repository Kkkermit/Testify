import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { deactivateSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { banInOrder, closeLiftedSoftban, HONEYPOT_BAN, softbanReason } from "@lib/moderation/bans.util";
import { auditReason } from "@lib/moderation/moderationActions.util";

jest.mock("@database/repositories/moderationRepository", () => ({
	deactivateSoftban: jest.fn(() => Promise.resolve(true)),
	getActiveSoftban: jest.fn(() => Promise.resolve({})),
}));

const USER = "100000000000000002";
const { UnknownBan } = RESTJSONErrorCodes;
const NOT_BANNED = new DiscordAPIError({ code: UnknownBan, message: "" }, UnknownBan, 404, "GET", "", {});

/** Hears of an unban while Discord answers a lookup with this ban, or fails it with this error. */
async function hearOfUnban(answer: { reason: string | null } | Error): Promise<jest.Mock> {
	const fetch = jest.fn(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
	await closeLiftedSoftban({ id: "900000000000000001", bans: { fetch } } as never, USER);
	return fetch;
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("closeLiftedSoftban", () => {
	/** The event can come seconds late, and a softban given in between was left with nothing to end it. */
	it("keeps the record of a softban given since the unban, the honeypot's too", async () => {
		await hearOfUnban({ reason: auditReason(softbanReason("mandy", 60_000, "x".repeat(600))) });
		await hearOfUnban({ reason: `${HONEYPOT_BAN}: posted in #trap.` });

		expect(deactivateSoftban).not.toHaveBeenCalled();
	});

	it("closes it when nobody is banned, or a ban that is not a softban stands", async () => {
		await hearOfUnban(NOT_BANNED);
		await hearOfUnban({ reason: "mandy: spam" });
		await hearOfUnban({ reason: null });

		expect(deactivateSoftban).toHaveBeenCalledTimes(3);
	});

	it("keeps it when Discord does not say", async () => {
		await expect(hearOfUnban(new Error("aborted"))).resolves.toBeDefined();

		expect(deactivateSoftban).not.toHaveBeenCalled();
	});

	it("asks Discord nothing about somebody with no softban", async () => {
		jest.mocked(getActiveSoftban).mockResolvedValueOnce(null);

		expect(await hearOfUnban(NOT_BANNED)).not.toHaveBeenCalled();
	});

	it("waits for a ban of the same person that is being given", async () => {
		let release = (): void => undefined;
		const giving = banInOrder("900000000000000001", USER, () => new Promise<void>((done) => (release = done)));
		const heard = hearOfUnban(NOT_BANNED);
		await new Promise((resolve) => setImmediate(resolve));
		expect(getActiveSoftban).not.toHaveBeenCalled();

		release();
		await Promise.all([giving, heard]);
		expect(getActiveSoftban).toHaveBeenCalledTimes(1);
	});
});
