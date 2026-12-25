import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { deactivateSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { banInOrder, closeLiftedSoftban, HONEYPOT_BAN, softbanReason } from "@lib/moderation/bans.util";
import { auditReason } from "@lib/moderation/moderationActions.util";

jest.mock("@database/repositories/moderationRepository", () => ({
	deactivateSoftban: jest.fn(() => Promise.resolve(true)),
	getActiveSoftban: jest.fn(() => Promise.resolve({})),
}));

const USER = "100000000000000002";

const refusal = (code: number): DiscordAPIError => new DiscordAPIError({ code, message: "" }, code, 404, "GET", "", {});
const NOT_BANNED = refusal(RESTJSONErrorCodes.UnknownBan);

/** Hears of an unban while Discord answers a lookup with this ban, or fails it with this error. */
async function hearOfUnban(answer: { reason: string | null } | Error): Promise<void> {
	const fetch = () => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer));
	await closeLiftedSoftban({ id: "900000000000000001", bans: { fetch } } as never, USER);
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("closeLiftedSoftban", () => {
	/** The event can come seconds late, and a softban given in between was left with nothing to end it. */
	it("keeps the record of a softban given since the unban, the honeypot's too, or when Discord does not say", async () => {
		await hearOfUnban({ reason: auditReason(softbanReason("mandy", 60_000, "x".repeat(600))) });
		await hearOfUnban({ reason: `${HONEYPOT_BAN}: posted in #trap.` });
		await hearOfUnban(new Error("aborted"));

		expect(deactivateSoftban).not.toHaveBeenCalled();
	});

	/** Lifted by hand because the bot had lost Ban Members, it stayed open and would have ended the next ban too. */
	it("closes it when nobody is banned, the bot may not look, or a ban that is not a softban stands", async () => {
		await hearOfUnban(NOT_BANNED);
		await hearOfUnban(refusal(RESTJSONErrorCodes.MissingPermissions));
		await hearOfUnban({ reason: "mandy: spam" });
		await hearOfUnban({ reason: null });

		expect(deactivateSoftban).toHaveBeenCalledTimes(4);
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
