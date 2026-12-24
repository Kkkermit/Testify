import { AUDIT_EVENTS } from "@testify/shared";
import { auditSummary, draftFrom, saveBlocked, setGroup, toggleEvent } from "@/features/audit-log/auditLog.utils";
import { t } from "@/test/english";
import { auditLogConfig } from "@/test/fixtures/moderation";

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

describe("saveBlocked", () => {
	/** Turning it off deletes the record, so neither a channel nor an event is needed to do it. */
	it("allows turning it off with nothing chosen", () => {
		expect(saveBlocked({ enabled: false, channelId: null, events: [], routes: [] }, t)).toBeNull();
	});

	it("refuses a log with nowhere to post", () => {
		expect(saveBlocked({ enabled: true, channelId: null, events: ["banAdd"], routes: [] }, t)).toMatch(/channel/i);
	});

	it("refuses a log that would record nothing", () => {
		expect(saveBlocked({ enabled: true, channelId: "400000000000000001", events: [], routes: [] }, t)).toMatch(
			/at least one/i,
		);
	});
});

describe("draftFrom", () => {
	/** An unconfigured guild arrives with every event pre-ticked, so the first save is one click. */
	it("keeps the pre-ticked selection an unconfigured guild arrives with", () => {
		const draft = draftFrom({ ...auditLogConfig, events: [...AUDIT_EVENTS], all: true });

		expect(draft.events).toHaveLength(AUDIT_EVENTS.length);
	});
});

describe("auditSummary", () => {
	const saved = { enabled: true, channelId: "1", events: ["memberBan", "memberUnban"] as never, routes: [] };

	/** Recording with no channel or no events posts nothing, so the sentence must not claim it does. */
	it("says what is recorded and where, or that nothing is", () => {
		expect(auditSummary({ ...saved, enabled: false }, "#logs", t)).toBe("Nothing is recorded to a log channel.");
		expect(auditSummary({ ...saved, events: [] }, "#logs", t)).toBe("Nothing is recorded to a log channel.");
		expect(auditSummary(saved, "#logs", t)).toBe("2 kinds of server event are posted to #logs.");
		expect(auditSummary({ ...saved, events: [...AUDIT_EVENTS] }, "#logs", t)).toBe(
			"Every kind of server event is posted to #logs, including ones added later.",
		);
	});
});
