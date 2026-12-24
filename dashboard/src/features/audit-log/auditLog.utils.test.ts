import { AUDIT_EVENTS, type AuditLogConfigResponse, type AuditLogDraft } from "@testify/shared";
import {
	auditSummary,
	carryEdits,
	channelWarning,
	patchFrom,
	refusedPick,
	setGroup,
	toggleEvent,
} from "@/features/audit-log/auditLog.utils";
import { ApiError } from "@/lib/api";
import { t } from "@/test/english";
import { auditLogConfig, splitAuditLog } from "@/test/fixtures/moderation";

const channel = (id: string, name: string | null) =>
	({ id, name, kind: "text", position: 1, parentId: null, canSend: true }) as const;

const LOGS = "400000000000000010";
const MEMBER_LOGS = "400000000000000011";
const HIDDEN = "400000000000000012";
const CHANNELS = [channel(LOGS, "logs"), channel(MEMBER_LOGS, "logs-members"), channel(HIDDEN, null)];

describe("toggleEvent", () => {
	/** The saved list and the rendered list come from the same array, so ticking cannot reshuffle either. */
	it("keeps the selection in the canonical event order", () => {
		expect(toggleEvent(["voiceUpdate"], "messageDelete")).toEqual(["messageDelete", "voiceUpdate"]);
	});
});

describe("setGroup", () => {
	/** Ticking a group twice must not double its events, which a plain concat would do. */
	it("does not duplicate events that were already chosen", () => {
		const once = setGroup([], "Roles", true);

		expect(setGroup(once, "Roles", true)).toEqual(once);
	});
});

describe("patchFrom", () => {
	/** A channel sent along with it could be refused, and the log would stay on. */
	it("sends nothing but the switch when the log is turned off", () => {
		expect(patchFrom(auditLogConfig, { ...auditLogConfig, enabled: false, channelId: LOGS })).toEqual({
			enabled: false,
		});
	});

	it("has nothing to send for a log that was off and still is", () => {
		const off = { ...auditLogConfig, enabled: false };

		expect(patchFrom(off, { ...off, events: [] })).toBeNull();
	});
});

it("lays edits over what somebody else saved since, and leaves a log they turned off as off", () => {
	const was: AuditLogDraft = { enabled: true, channelId: LOGS, events: ["roleCreate", "banAdd"], routes: [] };
	const draft: AuditLogDraft = { ...was, channelId: MEMBER_LOGS, events: ["banAdd"] };
	const now: AuditLogDraft = {
		...was,
		events: ["roleCreate", "banAdd", "voiceUpdate"],
		routes: [{ scope: "Roles", channelId: HIDDEN }],
	};

	expect(carryEdits(draft, was, now)).toEqual({ ...now, channelId: MEMBER_LOGS, events: ["banAdd", "voiceUpdate"] });
	expect(carryEdits(draft, was, { ...now, enabled: false }).enabled).toBe(false);
});

describe("channelWarning", () => {
	it("names the channel and what is missing, says a deleted one is deleted, and passes over the rest", () => {
		const problems = [
			{ channelId: LOGS, gone: false, missing: ["SendMessages", "EmbedLinks"] },
			{ channelId: HIDDEN, gone: false, missing: ["EmbedLinks"] },
			{ channelId: "400000000000000099", gone: true, missing: [] },
		];

		expect(channelWarning(LOGS, problems, CHANNELS, t)).toMatch(/#logs, .*Missing there: Send Messages, Embed Links\./);
		expect(channelWarning(HIDDEN, problems, CHANNELS, t)).toContain("a channel you can’t see");
		expect(channelWarning("400000000000000099", problems, CHANNELS, t)).toMatch(/was deleted, so its logs/);
		expect(channelWarning(MEMBER_LOGS, problems, CHANNELS, t)).toBeNull();
	});
});

describe("refusedPick", () => {
	const both = { channelId: LOGS, routes: [{ scope: "Members" as const, channelId: MEMBER_LOGS }] };
	const refusal = (message: string, code = "invalid"): ApiError => new ApiError(400, { error: { code, message } });

	/** One channel's name can start another's, and the refusal belongs beside the one it names. */
	it("finds the picker whose channel the refusal names", () => {
		expect(refusedPick(both, refusal("I need these in #logs-members: Embed Links"), CHANNELS, t)?.picker).toBe(
			"Members",
		);
		expect(refusedPick(both, refusal("I need these in #logs: Embed Links"), CHANNELS, t)?.picker).toBe("main");
	});

	it("takes the only channel sent, and does not guess between two or blame one for a fault elsewhere", () => {
		const unnamed = "You cannot post in that channel yourself.";

		expect(refusedPick({ channelId: LOGS }, refusal(unnamed, "channel_out_of_reach"), CHANNELS, t)?.picker).toBe(
			"main",
		);
		expect(refusedPick(both, refusal(unnamed, "channel_out_of_reach"), CHANNELS, t)).toBeNull();
		expect(refusedPick({ channelId: LOGS }, refusal("Away.", "database_unreachable"), CHANNELS, t)).toBeNull();
	});
});

describe("auditSummary", () => {
	const saved: AuditLogConfigResponse = { ...auditLogConfig, channelId: LOGS, events: ["banAdd", "roleCreate"] };

	/** Recording with no channel or no events posts nothing, so the sentence must not claim it does. */
	it("says what is recorded and where, or that nothing is", () => {
		expect(auditSummary({ ...saved, enabled: false }, CHANNELS, t)).toBe("Nothing is recorded to a log channel.");
		expect(auditSummary({ ...saved, events: [] }, CHANNELS, t)).toBe("Nothing is recorded to a log channel.");
		expect(auditSummary(saved, CHANNELS, t)).toBe("2 kinds of server event are posted to #logs.");
		expect(auditSummary({ ...saved, events: [...AUDIT_EVENTS] }, CHANNELS, t)).toBe(
			"Every kind of server event is posted to #logs, including ones added later.",
		);
	});

	it("counts the channels once there are several, and leads with logs being lost", () => {
		const routes = [{ scope: "Members" as const, channelId: MEMBER_LOGS }];

		expect(auditSummary({ ...saved, routes }, CHANNELS, t)).toBe(
			"2 of 18 kinds of server event are recorded, across 2 channels.",
		);
		expect(auditSummary(splitAuditLog, CHANNELS, t)).toMatch(/^The logs for 2 channels are being lost\./);
	});
});
