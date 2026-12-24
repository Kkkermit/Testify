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
	if (enabled.includes("all")) return [...AUDIT_EVENTS];

	return enabled.filter(isAuditEvent);
}

/** Collapses a full selection to `all`, so events added later are logged too. */
export function collapseEnabled(events: AuditEvent[]): string[] {
	return events.length === AUDIT_EVENTS.length ? ["all"] : events;
}

/** What a channel of its own can be given to: a whole group of events, or one event. */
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

/** Where one event is posted: its own channel, or its group's, or the main one. */
export function auditChannelFor(config: AuditChannels, event: AuditEvent): string {
	return (
		auditRouteOf(config.routes, event) ?? auditRouteOf(config.routes, AUDIT_EVENT_GROUP[event]) ?? config.channelId
	);
}

/** Every channel the events that are on would be posted in, each once. */
export function auditChannelsInUse(config: AuditChannels, events: readonly AuditEvent[]): string[] {
	return [...new Set(events.map((event) => auditChannelFor(config, event)))];
}

/** The routes with one scope pointed at a channel, or at nothing, in the order `AUDIT_SCOPES` lists them. */
export function withAuditRoute(
	routes: readonly AuditRoute[],
	scope: AuditScope,
	channelId: string | null,
): AuditRoute[] {
	const next = routes.filter((route) => route.scope !== scope);
	if (channelId !== null) next.push({ scope, channelId });
	return next.sort((a, b) => AUDIT_SCOPES.indexOf(a.scope) - AUDIT_SCOPES.indexOf(b.scope));
}

/** A channel the log uses and the bot cannot post in, so what should be there is being lost. */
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

/** What a test sent to every channel in use did, one line per channel. */
export interface AuditLogTestResult {
	/** `reason` is why nothing arrived, in words to show as they are; null when the channel is gone, which says it all. */
	results: { channelId: string; delivered: boolean; reason: string | null }[];
}

export const auditLogPutSchema = z.object({
	enabled: z.boolean(),
	channelId: snowflake.nullable(),
	events: z.array(z.enum(AUDIT_EVENTS)).max(AUDIT_EVENTS.length),
	routes: z
		.array(z.object({ scope: z.enum(AUDIT_SCOPES), channelId: snowflake }))
		.max(AUDIT_SCOPES.length)
		.refine((routes) => new Set(routes.map((route) => route.scope)).size === routes.length, "one channel each"),
});

export type AuditLogPut = z.infer<typeof auditLogPutSchema>;

/** The whole log as a form holds it, before anything is saved. */
export interface AuditLogDraft {
	enabled: boolean;
	channelId: string | null;
	events: AuditEvent[];
	routes: AuditRoute[];
}

/** Only what changes, so a channel somebody else chose, or one deleted since, is never sent back to be refused. */
export const auditLogPatchSchema = z
	.object({
		enabled: z.boolean().optional(),
		channelId: snowflake.optional(),
		events: z.array(z.enum(AUDIT_EVENTS)).max(AUDIT_EVENTS.length).optional(),
		/** Null takes a scope's own channel away. */
		routes: z
			.array(z.object({ scope: z.enum(AUDIT_SCOPES), channelId: snowflake.nullable() }))
			.max(AUDIT_SCOPES.length)
			.refine((routes) => new Set(routes.map((route) => route.scope)).size === routes.length, "one channel each")
			.optional(),
	})
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type AuditLogPatch = z.infer<typeof auditLogPatchSchema>;

/** What would turn `saved` into `draft`, or null when they already agree. */
export function auditLogPatchOf(saved: AuditLogDraft, draft: AuditLogDraft): AuditLogPatch | null {
	const patch: AuditLogPatch = {};
	if (saved.enabled !== draft.enabled) patch.enabled = draft.enabled;
	if (draft.channelId !== null && saved.channelId !== draft.channelId) patch.channelId = draft.channelId;
	if (saved.events.length !== draft.events.length || draft.events.some((event) => !saved.events.includes(event))) {
		patch.events = draft.events;
	}

	const routes = AUDIT_SCOPES.flatMap((scope) => {
		const channelId = auditRouteOf(draft.routes, scope);
		return channelId === auditRouteOf(saved.routes, scope) ? [] : [{ scope, channelId }];
	});
	if (routes.length > 0) patch.routes = routes;

	return Object.keys(patch).length === 0 ? null : patch;
}

export function auditLogChanged(saved: AuditLogConfigResponse, draft: AuditLogPut): boolean {
	if (saved.enabled !== draft.enabled || saved.channelId !== draft.channelId) return true;

	if (saved.events.length !== draft.events.length || draft.events.some((event) => !saved.events.includes(event))) {
		return true;
	}

	return (
		saved.routes.length !== draft.routes.length ||
		draft.routes.some((route) => auditRouteOf(saved.routes, route.scope) !== route.channelId)
	);
}
