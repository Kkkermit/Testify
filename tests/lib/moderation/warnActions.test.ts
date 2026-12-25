import {
	getWarnLadder,
	recordWarning,
	setWarningCase,
	setWarningStep,
} from "@database/repositories/moderationRepository";
import { recordCase } from "@lib/moderation/caseActions.util";
import {
	applyWarnStep,
	issueWarning,
	ladderOf,
	warningActionText,
	warnProblemText,
} from "@lib/moderation/warnActions.util";

jest.mock("@database/repositories/moderationRepository", () => ({
	deactivateSoftban: jest.fn(() => Promise.resolve(false)),
	getWarnLadder: jest.fn(() => Promise.resolve(null)),
	listGuildWarnings: jest.fn(() => Promise.resolve([])),
	recordWarning: jest.fn(),
	saveWarnLadder: jest.fn(),
	setWarningCase: jest.fn(() => Promise.resolve()),
	setWarningStep: jest.fn(() => Promise.resolve()),
}));
jest.mock("@lib/moderation/caseActions.util", () => ({ recordCase: jest.fn(() => Promise.resolve({ number: 7 })) }));
jest.mock("@lib/appeals/appealLink.util", () => ({
	appealFields: jest.fn(() => Promise.resolve([{ name: "Appeal", value: "Sign in" }])),
}));

const GUILD = "900000000000000001";
const USER = "100000000000000002";

const warned = jest.mocked(recordWarning);
const ENTRY = { warnId: "abcd1234", reason: "spam", timestamp: new Date(), edits: [] };
const countIs = (count: number) => warned.mockResolvedValue({ entry: { ...ENTRY }, count } as never);
const ladder = jest.mocked(getWarnLadder);
const recorded = jest.mocked(setWarningStep);

function world(options: { inServer?: boolean; outranked?: boolean } = {}) {
	const reachable = options.outranked !== true;
	const user = { id: USER, username: "someone", send: jest.fn(() => Promise.resolve()) };
	const member =
		options.inServer === false
			? null
			: {
					user,
					moderatable: reachable,
					kickable: reachable,
					bannable: reachable,
					timeout: jest.fn(() => Promise.resolve()),
					kick: jest.fn(() => Promise.resolve()),
				};
	const guild = { id: GUILD, name: "Test Server", members: { ban: jest.fn(() => Promise.resolve()) } };

	return { user, member, guild };
}

function steps(...actions: Record<string, unknown>[]) {
	ladder.mockResolvedValue({ steps: actions } as never);
}

beforeEach(() => {
	jest.clearAllMocks();
	ladder.mockResolvedValue(null);
	countIs(1);
});

describe("ladderOf", () => {
	/** A step written by hand or by an older build must not reach Discord as a timeout of NaN minutes. */
	it("drops a stored step that is not a real one", () => {
		expect(
			ladderOf({ steps: [{ action: "kick" }, { action: "timeout", minutes: 7 }, { action: "explode" }] }).steps,
		).toEqual([{ action: "kick" }]);
	});

	/** A record from before warnings expired, or one edited by hand, counts every warning rather than an odd window. */
	it("reads a window only when it is one the server could have chosen", () => {
		expect([
			ladderOf({ steps: [], expireAfterDays: 30 }).expireAfterDays,
			ladderOf({ steps: [], expireAfterDays: 31 }).expireAfterDays,
			ladderOf({ steps: [] }).expireAfterDays,
		]).toEqual([30, null, null]);
	});
});

describe("issueWarning", () => {
	const moderator = { id: "100000000000000001", tag: "mod" };

	/** With a window set, old warnings stop pushing a member up the steps, and the member is told what was counted. */
	it("counts only the warnings inside the server's window", async () => {
		ladder.mockResolvedValue({ steps: [{ action: "warn" }], expireAfterDays: 30 } as never);
		const { user, member, guild } = world();
		const before = Date.now();

		await issueWarning({ guild: guild as never, user: user as never, member: member as never, moderator, reason: "x" });

		const since = warned.mock.calls[0]?.[5];
		expect(since?.getTime()).toBeGreaterThanOrEqual(before - 30 * 86_400_000);
		expect(since?.getTime()).toBeLessThanOrEqual(Date.now() - 30 * 86_400_000);
		expect(JSON.stringify(user.send.mock.calls[0])).toContain("Warnings in the last 30 days");
	});

	/** A second warning mutes for ten minutes. */
	it("carries out the step the warning's number lands on", async () => {
		steps({ action: "warn" }, { action: "timeout", minutes: 10 }, { action: "kick" }, { action: "ban" });
		countIs(2);
		const { user, member, guild } = world();

		const issued = await issueWarning({
			guild: guild as never,
			user: user as never,
			member: member as never,
			moderator,
			reason: "spam",
		});

		expect(member?.timeout).toHaveBeenCalledWith(600_000, expect.stringContaining("warning 2"));
		expect(issued.outcome.problem).toBeNull();
	});

	/** The list shows what each warning did, which only a record written at the time can say. */
	it("records the step on the warning, and whether it happened", async () => {
		steps({ action: "kick" });
		const { user, member, guild } = world({ outranked: true });

		const issued = await issueWarning({
			guild: guild as never,
			user: user as never,
			member: member as never,
			moderator,
			reason: "x",
		});

		expect(recorded).toHaveBeenCalledWith(GUILD, USER, "abcd1234", "kick", "outranked");
		expect(issued.entry).toMatchObject({ step: "kick", stepProblem: "outranked" });
	});

	/** A kicked or banned member can no longer be messaged, so the DM has to leave first. */
	it("tells the member before it acts, and says what is coming", async () => {
		steps({ action: "kick" });
		const { user, member, guild } = world();
		const order: string[] = [];
		user.send.mockImplementation(() => {
			order.push("dm");
			return Promise.resolve();
		});
		member?.kick.mockImplementation(() => {
			order.push("kick");
			return Promise.resolve();
		});

		await issueWarning({ guild: guild as never, user: user as never, member: member as never, moderator, reason: "x" });

		expect(order).toEqual(["dm", "kick"]);
		expect(JSON.stringify(user.send.mock.calls[0])).toContain("Kick");
	});

	it("tells somebody its step bans where to appeal", async () => {
		steps({ action: "ban" });
		const { user, member, guild } = world();

		const { outcome } = await issueWarning({
			guild: guild as never,
			user: user as never,
			member: member as never,
			moderator,
			reason: "x",
		});

		expect(outcome.problem).toBeNull();
		expect(JSON.stringify(user.send.mock.calls[0])).toContain("Appeal");
	});

	/** The warning still counts; the moderator is told why the step did not happen rather than the command failing. */
	it("keeps the warning and names the reason when the bot is outranked", async () => {
		steps({ action: "kick" });
		const { user, member, guild } = world({ outranked: true });

		const issued = await issueWarning({
			guild: guild as never,
			user: user as never,
			member: member as never,
			moderator,
			reason: "x",
		});

		expect(member?.kick).not.toHaveBeenCalled();
		expect(issued.outcome.problem).toBe("outranked");
		// A step that never happened is no case of its own.
		expect(jest.mocked(recordCase).mock.calls.map(([, input]) => input.action)).toEqual(["warn"]);
	});

	/** Somebody whose step cannot happen was still told that they were being kicked. */
	it("tells nobody of a punishment that cannot be carried out", async () => {
		steps({ action: "kick" });
		const { user, member, guild } = world({ outranked: true });

		await issueWarning({ guild: guild as never, user: user as never, member: member as never, moderator, reason: "x" });

		expect(JSON.stringify(user.send.mock.calls[0])).toContain("You were warned");
		expect(JSON.stringify(user.send.mock.calls[0])).not.toContain("Kick");
	});

	/** A server that asks its moderators for two-factor refuses a kick the bot's own permissions allow. */
	it("takes a punishment Discord refused back out of the note", async () => {
		steps({ action: "kick" });
		const { user, member, guild } = world();
		const edit = jest.fn(() => Promise.resolve());
		user.send.mockResolvedValueOnce({ edit } as never);
		member?.kick.mockRejectedValueOnce(new Error("60003"));

		await issueWarning({ guild: guild as never, user: user as never, member: member as never, moderator, reason: "x" });

		expect(JSON.stringify(user.send.mock.calls[0])).toContain("Kick");
		expect(JSON.stringify(edit.mock.calls[0])).toContain("You were warned");
		expect(JSON.stringify(edit.mock.calls[0])).not.toContain("Kick");
	});

	/** The link filter banned people without a word, so nobody it banned heard why or where to appeal. */
	it("messages somebody it warned quietly only when it punishes them", async () => {
		steps({ action: "warn" }, { action: "ban" });
		const { user, member, guild } = world();
		const quietly = { guild, user, member, moderator, reason: "link", quietly: true } as never;

		await issueWarning(quietly);
		expect(user.send).not.toHaveBeenCalled();

		countIs(2);
		await issueWarning(quietly);
		expect(JSON.stringify(user.send.mock.calls[0])).toContain("Appeal");
	});

	/** The warning carries its case number, so the case list does not read it again as an earlier warning. */
	it("ties the warning to its case", async () => {
		const { user, member, guild } = world();

		const issued = await issueWarning({
			guild: guild as never,
			user: user as never,
			member: member as never,
			moderator,
			reason: "x",
		});

		expect(setWarningCase).toHaveBeenCalledWith(GUILD, USER, issued.entry.warnId, 7);
		expect(issued.entry.caseNumber).toBe(7);
	});
});

describe("applyWarnStep", () => {
	it("never cuts short a longer timeout somebody is already in", async () => {
		const { user, member, guild } = world();
		const step = { action: "timeout", minutes: 10 } as const;
		const inHours = (hours: number) => ({ communicationDisabledUntilTimestamp: Date.now() + hours * 3_600_000 });

		await expect(
			applyWarnStep(guild as never, user as never, Object.assign(member!, inHours(5)) as never, step, "r"),
		).resolves.toBe("longer");
		expect(member?.timeout).not.toHaveBeenCalled();

		await applyWarnStep(guild as never, user as never, Object.assign(member!, inHours(-5)) as never, step, "r");
		expect(member?.timeout).toHaveBeenCalledTimes(1);
	});

	it("cannot time out or kick somebody who has left, and says so", async () => {
		const { user, guild } = world({ inServer: false });

		await expect(applyWarnStep(guild as never, user as never, null, { action: "kick" }, "r")).resolves.toBe("left");
	});

	/** Discord refuses the whole timeout, kick or ban over a reason past 512, and a warning's reason alone can be 500. */
	it("fits the reason within Discord's 512 characters for every step", async () => {
		const { user, member, guild } = world();
		const reason = `mod: ${"x".repeat(600)} (warning 3)`;

		await applyWarnStep(guild as never, user as never, member as never, { action: "timeout", minutes: 5 }, reason);
		await applyWarnStep(guild as never, user as never, member as never, { action: "kick" }, reason);
		await applyWarnStep(guild as never, user as never, member as never, { action: "ban" }, reason);

		const argument = (mock: jest.Mock | undefined, index: number): unknown =>
			(mock?.mock.calls[0] as unknown[] | undefined)?.[index];
		const sent = [
			argument(member?.timeout, 1) as string | undefined,
			argument(member?.kick, 0) as string | undefined,
			(argument(guild.members.ban, 1) as { reason?: string } | undefined)?.reason,
		];
		expect(sent.map((text) => (text ?? "").length > 0 && (text ?? "").length <= 512)).toEqual([true, true, true]);
	});

	it("reports Discord refusing rather than throwing", async () => {
		const { user, member, guild } = world();
		member?.timeout.mockRejectedValue(new Error("Missing Permissions"));

		await expect(
			applyWarnStep(guild as never, user as never, member as never, { action: "timeout", minutes: 5 }, "r"),
		).resolves.toBe("refused");
	});
});

describe("warningActionText", () => {
	/** Every warning from before punishments existed was only ever a warning. */
	it("reads a warning with no step as a plain warning", () => {
		expect(warningActionText({})).toBe("Warning only");
		expect(warningActionText({ step: "nonsense", stepProblem: "left" })).toBe("Warning only");
	});
});

describe("warnProblemText", () => {
	it("names the permission the step needed", () => {
		expect(warnProblemText("outranked", { action: "kick" })).toContain("Kick Members");
		expect(warnProblemText("refused", { action: "timeout", minutes: 5 })).toContain("Moderate Members");
		expect(warnProblemText("left", { action: "ban" })).toMatch(/no longer/);
	});
});
