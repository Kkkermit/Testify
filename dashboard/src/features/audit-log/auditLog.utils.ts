import {
	AUDIT_EVENTS,
	type AuditChannelProblem,
	auditChannelsInUse,
	type AuditEvent,
	auditEventsIn,
	type AuditGroup,
	type AuditLogConfigResponse,
	type AuditLogDraft,
	type AuditLogPatch,
	auditLogPatchOf,
	auditRouteOf,
	type AuditScope,
	type ChannelSummary,
	withAuditRoute,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { ApiError } from "@/lib/api";
import { channelLabel } from "@/lib/channels";

export type GroupState = "none" | "some" | "all";

/** A picker on the page: the main channel's, or the one a group or an event has of its own. */
export type AuditPicker = "main" | AuditScope;

interface PickedChannel {
	picker: AuditPicker;
	channelId: string;
}

export function draftFrom({ enabled, channelId, events, routes }: AuditLogConfigResponse): AuditLogDraft {
	return { enabled, channelId, events, routes };
}

/** What Save would send, or null for nothing. Turning the log off forgets the rest, so it goes alone. */
export function patchFrom(saved: AuditLogConfigResponse, draft: AuditLogDraft): AuditLogPatch | null {
	if (!draft.enabled) return saved.enabled ? { enabled: false } : null;
	return auditLogPatchOf(draftFrom(saved), draft);
}

/** What was edited of one saved log, laid over another. */
export function carryEdits(draft: AuditLogDraft, was: AuditLogDraft, now: AuditLogDraft): AuditLogDraft {
	const { enabled, channelId, events, routes = [] } = auditLogPatchOf(was, draft) ?? {};
	return {
		enabled: enabled ?? now.enabled,
		channelId: channelId ?? now.channelId,
		events: AUDIT_EVENTS.filter((event) => events?.[event] ?? now.events.includes(event)),
		routes: routes.reduce((kept, route) => withAuditRoute(kept, route.scope, route.channelId), now.routes),
	};
}

export function pickedChannel(draft: AuditLogDraft, picker: AuditPicker): string | null {
	return picker === "main" ? draft.channelId : auditRouteOf(draft.routes, picker);
}

function ordered(events: Iterable<AuditEvent>): AuditEvent[] {
	const chosen = new Set(events);
	return AUDIT_EVENTS.filter((event) => chosen.has(event));
}

export function toggleEvent(events: AuditEvent[], event: AuditEvent): AuditEvent[] {
	return events.includes(event) ? events.filter((each) => each !== event) : ordered([...events, event]);
}

export function setGroup(events: AuditEvent[], group: AuditGroup, on: boolean): AuditEvent[] {
	const inGroup = auditEventsIn(group);

	return on ? ordered([...events, ...inGroup]) : events.filter((event) => !inGroup.includes(event));
}

export function groupState(events: AuditEvent[], group: AuditGroup): GroupState {
	const inGroup = auditEventsIn(group);
	const chosen = inGroup.filter((event) => events.includes(event)).length;

	if (chosen === 0) return "none";
	return chosen === inGroup.length ? "all" : "some";
}

/** The choice of having no channel of its own, naming the channel that leaves it on. */
export function inheritedLabel(
	same: string,
	channelId: string | null,
	channels: readonly ChannelSummary[],
	t: TFunction,
): string {
	return channelId === null
		? same
		: t("auditLog.sameIn", { same, channel: channelLabel(channels, channelId, t, "title") });
}

/** What the server found wrong with a channel the log is losing posts in, or null when it found nothing. */
export function channelWarning(
	channelId: string,
	problems: readonly AuditChannelProblem[],
	channels: readonly ChannelSummary[],
	t: TFunction,
): string | null {
	const problem = problems.find((each) => each.channelId === channelId);
	if (problem === undefined) return null;
	if (problem.gone) return t("auditLog.channelDeleted");

	return t("auditLog.channelBlocked", {
		channel: channelLabel(channels, channelId, t),
		permissions: problem.missing.map((flag) => permissionLabel(flag, t)).join(t("common.listSeparator")),
	});
}

const ABOUT_A_CHANNEL: ReadonlySet<string> = new Set(["invalid", "channel_out_of_reach", "bot_missing_permission"]);

/** The picker a refused save was about: the one whose channel the refusal names, or the only channel it sent. */
export function refusedPick(
	patch: AuditLogPatch | undefined,
	error: Error | null,
	channels: readonly ChannelSummary[],
	t: TFunction,
): PickedChannel | null {
	if (patch === undefined || !(error instanceof ApiError) || !ABOUT_A_CHANNEL.has(error.code)) return null;

	const main: PickedChannel[] = patch.channelId === undefined ? [] : [{ picker: "main", channelId: patch.channelId }];
	const own = (patch.routes ?? []).flatMap(({ scope, channelId }) =>
		channelId === null ? [] : [{ picker: scope, channelId }],
	);
	const picks: PickedChannel[] = [...main, ...own];

	// The longest first, so #logs is not taken for the one named in a refusal about #logs-members.
	const named = picks
		.map((pick) => ({ pick, name: channelLabel(channels, pick.channelId, t) }))
		.sort((a, b) => b.name.length - a.name.length)
		.find(({ name }) => error.message.includes(name));
	if (named !== undefined) return named.pick;

	return new Set(picks.map((pick) => pick.channelId)).size === 1 ? (picks[0] ?? null) : null;
}

/** Leads with logs being lost, since a sentence saying where they are posted would be wrong. */
export function auditSummary(
	saved: AuditLogDraft & Pick<AuditLogConfigResponse, "problems">,
	channels: readonly ChannelSummary[],
	t: TFunction,
): string {
	if (!saved.enabled || saved.channelId === null || saved.events.length === 0) return t("auditLog.summaryOff");
	if (saved.problems.length > 0) return t("auditLog.summaryLost", { count: saved.problems.length });

	const used = auditChannelsInUse({ channelId: saved.channelId, routes: saved.routes }, saved.events);
	if (used.length > 1) {
		return t("auditLog.summarySpread", {
			recorded: saved.events.length,
			total: AUDIT_EVENTS.length,
			count: used.length,
		});
	}

	const channel = channelLabel(channels, used[0] ?? null, t);
	return saved.events.length === AUDIT_EVENTS.length
		? t("auditLog.summaryAll", { channel })
		: t("auditLog.summarySome", { count: saved.events.length, channel });
}
