import { z } from "zod";
import { snowflake } from "./schemas";

export const AUDIT_EVENTS = [
	"messageDelete",
	"messageUpdate",
	"channelCreate",
	"channelDelete",
	"channelUpdate",
	"roleCreate",
	"roleDelete",
	"roleUpdate",
	"memberJoin",
	"memberLeave",
	"memberUpdate",
	"banAdd",
	"banRemove",
	"honeypotCatch",
	"emojiUpdate",
	"guildUpdate",
	"inviteUpdate",
	"threadUpdate",
	"voiceUpdate",
] as const;

export type AuditEvent = (typeof AUDIT_EVENTS)[number];

export const AUDIT_GROUPS = ["Messages", "Channels", "Roles", "Members", "Server"] as const;

export type AuditGroup = (typeof AUDIT_GROUPS)[number];

export const AUDIT_EVENT_GROUP: Record<AuditEvent, AuditGroup> = {
	messageDelete: "Messages",
	messageUpdate: "Messages",
	channelCreate: "Channels",
	channelDelete: "Channels",
	channelUpdate: "Channels",
	roleCreate: "Roles",
	roleDelete: "Roles",
	roleUpdate: "Roles",
	memberJoin: "Members",
	memberLeave: "Members",
	memberUpdate: "Members",
	banAdd: "Members",
	banRemove: "Members",
	honeypotCatch: "Members",
	emojiUpdate: "Server",
	guildUpdate: "Server",
	inviteUpdate: "Server",
	threadUpdate: "Channels",
	voiceUpdate: "Members",
};

export function isAuditEvent(value: string): value is AuditEvent {
	return (AUDIT_EVENTS as readonly string[]).includes(value);
}

export function isAuditGroup(value: string): value is AuditGroup {
	return (AUDIT_GROUPS as readonly string[]).includes(value);
}

export function auditEventsIn(group: AuditGroup): AuditEvent[] {
	return AUDIT_EVENTS.filter((event) => AUDIT_EVENT_GROUP[event] === group);
}

/** Expands the stored `all` shorthand so a menu or a checklist can tick each option. */
export function resolveEnabled(enabled: string[]): AuditEvent[] {
	return AUDIT_EVENTS.filter((event) => enabled.includes("all") || enabled.includes(event));
}

/** Collapses a full selection to `all`, so events added later are logged too. */
export function collapseEnabled(events: AuditEvent[]): string[] {
	return events.length === AUDIT_EVENTS.length ? ["all"] : events;
}

/** What can be given a channel of its own. */
export const AUDIT_SCOPES = [...AUDIT_GROUPS, ...AUDIT_EVENTS] as const;

export type AuditScope = (typeof AUDIT_SCOPES)[number];

export interface AuditRoute {
	scope: AuditScope;
	channelId: string;
}

interface AuditChannels {
	channelId: string;
	routes: AuditRoute[];
}

export function isAuditScope(value: string): value is AuditScope {
	return (AUDIT_SCOPES as readonly string[]).includes(value);
}

export function auditRouteOf(routes: readonly AuditRoute[], scope: AuditScope): string | null {
	return routes.find((route) => route.scope === scope)?.channelId ?? null;
}

export function auditChannelFor(config: AuditChannels, event: AuditEvent): string {
	return (
		auditRouteOf(config.routes, event) ?? auditRouteOf(config.routes, AUDIT_EVENT_GROUP[event]) ?? config.channelId
	);
}

export function auditChannelsInUse(config: AuditChannels, events: readonly AuditEvent[]): string[] {
	return [...new Set(events.map((event) => auditChannelFor(config, event)))];
}

export function withAuditRoute(
	routes: readonly AuditRoute[],
	scope: AuditScope,
	channelId: string | null,
): AuditRoute[] {
	const next = routes.filter((route) => route.scope !== scope);
	if (channelId !== null) next.push({ scope, channelId });
	return next.sort((a, b) => AUDIT_SCOPES.indexOf(a.scope) - AUDIT_SCOPES.indexOf(b.scope));
}

export interface AuditChannelProblem {
	channelId: string;
	/** True when the channel has been deleted; otherwise `missing` names the permissions the bot lacks there. */
	gone: boolean;
	missing: string[];
}

export interface AuditLogConfigResponse {
	/** False when no record exists at all, which is how the bot stores "off". */
	enabled: boolean;
	channelId: string | null;
	events: AuditEvent[];
	/** True when the guild is on the `all` shorthand, and so opted in to events added later. */
	all: boolean;
	/** The groups and events with a channel of their own; everything else goes to `channelId`. */
	routes: AuditRoute[];
	problems: AuditChannelProblem[];
	/** False when the bot lacks View Audit Log, so a post cannot say who made the change. */
	namesActor: boolean;
}

export interface AuditLogTestResult {
	/** `reason` is why nothing arrived, in words to show as they are; null when the channel is gone, which says it all. */
	results: { channelId: string; delivered: boolean; reason: string | null }[];
}

export interface AuditLogDraft {
	enabled: boolean;
	channelId: string | null;
	events: AuditEvent[];
	routes: AuditRoute[];
}

/** Only what changes, so a channel deleted since is never sent back to be refused, and nobody else's change is undone. */
export const auditLogPatchSchema = z
	.object({
		enabled: z.boolean().optional(),
		channelId: snowflake.optional(),
		events: z.partialRecord(z.enum(AUDIT_EVENTS), z.boolean()).optional(),
		/** Null takes a scope's own channel away. */
		routes: z
			.array(z.object({ scope: z.enum(AUDIT_SCOPES), channelId: snowflake.nullable() }))
			.max(AUDIT_SCOPES.length)
			.refine((routes) => new Set(routes.map((route) => route.scope)).size === routes.length, "one channel each")
			.optional(),
	})
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type AuditLogPatch = z.infer<typeof auditLogPatchSchema>;

export const EVERY_AUDIT_EVENT: AuditLogPatch["events"] = Object.fromEntries(
	AUDIT_EVENTS.map((event) => [event, true]),
);

export function auditLogPatchOf(saved: AuditLogDraft, draft: AuditLogDraft): AuditLogPatch | null {
	const patch: AuditLogPatch = {};
	if (saved.enabled !== draft.enabled) patch.enabled = draft.enabled;
	if (draft.channelId !== null && saved.channelId !== draft.channelId) patch.channelId = draft.channelId;

	const switched = AUDIT_EVENTS.filter((event) => saved.events.includes(event) !== draft.events.includes(event));
	if (switched.length > 0) {
		patch.events = Object.fromEntries(switched.map((event) => [event, draft.events.includes(event)]));
	}

	const routes = AUDIT_SCOPES.flatMap((scope) => {
		const channelId = auditRouteOf(draft.routes, scope);
		return channelId === auditRouteOf(saved.routes, scope) ? [] : [{ scope, channelId }];
	});
	if (routes.length > 0) patch.routes = routes;

	return Object.keys(patch).length === 0 ? null : patch;
}
