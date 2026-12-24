import { AUDIT_EVENT_LABELS } from "@lib/moderation/auditLabels.util";
import {
	AUDIT_EVENT_GROUP,
	AUDIT_EVENTS,
	AUDIT_GROUPS,
	type AuditLogConfigResponse,
	auditChannelFor,
	auditEventsIn,
	auditLogChanged,
	auditLogPatchOf,
	auditLogPutSchema,
	collapseEnabled,
	resolveEnabled,
	withAuditRoute,
} from "@testify/shared";

const saved: AuditLogConfigResponse = {
	enabled: true,
	channelId: "400000000000000001",
	events: ["banAdd", "roleCreate"],
	all: false,
	routes: [{ scope: "Members", channelId: "400000000000000002" }],
	problems: [],
	namesActor: true,
};

describe("the event list", () => {
	/** A missing label renders as an empty option in the panel's select, so the map has to cover the list exactly. */
	it("labels every event", () => {
		for (const event of AUDIT_EVENTS) {
			expect(AUDIT_EVENT_LABELS[event].label).not.toBe("");
			expect(AUDIT_GROUPS).toContain(AUDIT_EVENT_GROUP[event]);
		}
	});

	/** An event in no group would be unreachable on the dashboard, which renders group by group. */
	it("puts every event in exactly one group", () => {
		const grouped = AUDIT_GROUPS.flatMap((group) => auditEventsIn(group));

		expect(grouped.toSorted()).toEqual([...AUDIT_EVENTS].toSorted());
	});
});

describe("the all shorthand", () => {
	/** Storing every name would freeze a guild at today's list rather than opting it into later ones. */
	it("collapses a full selection back to all, and survives a round trip", () => {
		expect(collapseEnabled([...AUDIT_EVENTS])).toEqual(["all"]);
		expect(resolveEnabled(collapseEnabled([...AUDIT_EVENTS]))).toEqual([...AUDIT_EVENTS]);
	});
});

describe("auditLogChanged", () => {
	/** The two lists come from different places, so a reorder must not read as an edit. */
	it("ignores the order the events are in", () => {
		expect(auditLogChanged(saved, { ...saved, events: ["roleCreate", "banAdd"] })).toBe(false);
	});

	/** Same length, different members — a comparison that only counted would miss this. */
	it("notices a swap that keeps the count", () => {
		expect(auditLogChanged(saved, { ...saved, events: ["banAdd", "roleDelete"] })).toBe(true);
	});
});

describe("where an event is posted", () => {
	const config = {
		channelId: "main",
		routes: [
			{ scope: "Members" as const, channelId: "members" },
			{ scope: "memberJoin" as const, channelId: "joins" },
		],
	};

	it("prefers the event's own channel, then its group's, then the main one", () => {
		expect(auditChannelFor(config, "memberJoin")).toBe("joins");
		expect(auditChannelFor(config, "memberLeave")).toBe("members");
		expect(auditChannelFor(config, "messageDelete")).toBe("main");
	});

	it("replaces, adds and takes away one scope's channel and leaves the rest", () => {
		expect(withAuditRoute(config.routes, "Members", "new")).toContainEqual({ scope: "Members", channelId: "new" });
		expect(withAuditRoute(config.routes, "Members", null)).toEqual([{ scope: "memberJoin", channelId: "joins" }]);
	});

	it("counts a channel of its own as a change", () => {
		expect(auditLogChanged(saved, { ...saved, routes: [] })).toBe(true);
		expect(auditLogChanged(saved, { ...saved, routes: [{ scope: "Roles", channelId: "400000000000000002" }] })).toBe(
			true,
		);
	});
});

describe("auditLogPatchOf", () => {
	const draft = { enabled: true, channelId: saved.channelId, events: saved.events, routes: saved.routes };

	it("names only the channels that changed, and says when one is taken away", () => {
		const routes = [{ scope: "Roles" as const, channelId: "400000000000000003" }];

		expect(auditLogPatchOf(saved, draft)).toBeNull();
		expect(auditLogPatchOf(saved, { ...draft, events: ["banAdd"] })).toEqual({ events: ["banAdd"] });
		expect(auditLogPatchOf(saved, { ...draft, routes })).toEqual({
			routes: [
				{ scope: "Roles", channelId: "400000000000000003" },
				{ scope: "Members", channelId: null },
			],
		});
	});
});

describe("auditLogPutSchema", () => {
	it("rejects an event the bot cannot log", () => {
		expect(
			auditLogPutSchema.safeParse({ enabled: true, channelId: null, events: ["dropDatabase"], routes: [] }).success,
		).toBe(false);
	});

	it("rejects a channel that is not a snowflake", () => {
		expect(auditLogPutSchema.safeParse({ enabled: true, channelId: "nope", events: [], routes: [] }).success).toBe(
			false,
		);
	});
});
