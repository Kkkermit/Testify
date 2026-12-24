import { ButtonStyle } from "discord.js";
import { type BotLanguage } from "@config/languages";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { permissionList, say } from "@core/language";
import { button, channelSelect, confirmRow, option, row, select } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { AUDIT_EVENT_LABELS } from "@lib/moderation/auditLabels.util";
import { AUDIT_PANEL_ID } from "@lib/moderation/moderation.constants";
import {
	AUDIT_EVENT_GROUP,
	AUDIT_EVENTS,
	AUDIT_GROUPS,
	auditChannelFor,
	type AuditChannelProblem,
	type AuditEvent,
	auditEventsIn,
	type AuditGroup,
	type AuditLogConfigResponse,
	type AuditLogTestResult,
	auditRouteOf,
	type AuditScope,
	isAuditEvent,
} from "@testify/shared";

/** Audit logging, set up from one message: a home screen, one screen per group and one per event. */

export interface AuditPanelView {
	ownerId: string;
	language: BotLanguage;
	/** Where the same thing can be set up in a browser, when the dashboard is on. */
	hint?: string | null;
	/** What the last press did, or why it did nothing. */
	note?: string;
}

const GROUP_EMOJI: Record<AuditGroup, string> = {
	Messages: "✉️",
	Channels: "💬",
	Roles: "🏷️",
	Members: "👤",
	Server: "⚙️",
};

const MOST_PROBLEMS = 5;
const MOST_RESULTS = 8;

type On = AuditLogConfigResponse & { channelId: string };

const isOn = (state: AuditLogConfigResponse): state is On => state.enabled && state.channelId !== null;

const id = (view: AuditPanelView, action: string, ...args: string[]): string =>
	customId(AUDIT_PANEL_ID, action, ...args, view.ownerId);

function drawn(parts: ContainerPart[]): ContainerMessage {
	return containerMessage(container({ category: "settings", parts }));
}

const noted = ({ note }: AuditPanelView): ContainerPart[] => (note === undefined ? [] : [text(note)]);

const hinted = ({ hint }: AuditPanelView): ContainerPart[] => (typeof hint === "string" ? [text(`-# ${hint}`)] : []);

export function auditPanel(state: AuditLogConfigResponse, view: AuditPanelView): ContainerMessage {
	if (!isOn(state)) return offScreen(view);

	const warnings = [...problemLines(state, state.problems, view.language), ...actorWarning(state, view.language)];
	return drawn([
		text(
			`## ${theme.emoji.auditLog} Audit logging\n` +
				`Posting in <#${state.channelId}>, except where a group or an event has a channel of its own.\n` +
				`-# ${String(state.events.length)} of ${String(AUDIT_EVENTS.length)} kinds of event are on`,
		),
		...noted(view),
		...(warnings.length === 0 ? [] : [text(warnings.join("\n"))]),
		divider(),
		...AUDIT_GROUPS.map((group) =>
			sectionWithButton(
				groupLines(state, group),
				button({ id: id(view, "group", group), label: "Change", style: ButtonStyle.Secondary }),
			),
		),
		divider(),
		row(channelSelect({ id: id(view, "main"), placeholder: "Move the main channel…" })),
		row(
			button({
				id: id(view, "all"),
				label: "Turn everything on",
				disabled: state.events.length === AUDIT_EVENTS.length,
			}),
			button({
				id: id(view, "test"),
				label: "Send a test",
				style: ButtonStyle.Primary,
				disabled: state.events.length === 0,
			}),
			button({ id: id(view, "off"), label: "Turn off", style: ButtonStyle.Danger }),
		),
		...hinted(view),
	]);
}

function offScreen(view: AuditPanelView): ContainerMessage {
	return drawn([
		text(
			`## ${theme.emoji.auditLog} Audit logging\n` +
				"This is off. Choose a channel to turn it on with every kind of event, then change any of them.\n" +
				"-# The log quotes messages and names who did what, so choose a channel only your moderators can read.",
		),
		...noted(view),
		divider(),
		row(channelSelect({ id: id(view, "main"), placeholder: "Choose a channel for the log…" })),
		...hinted(view),
	]);
}

function onOf(state: On, group: AuditGroup): AuditEvent[] {
	return auditEventsIn(group).filter((event) => state.events.includes(event));
}

function groupLines(state: On, group: AuditGroup): string {
	const events = auditEventsIn(group);
	const on = onOf(state, group);
	const usual = auditRouteOf(state.routes, group) ?? state.channelId;
	return (
		`**${GROUP_EMOJI[group]} ${group}** in <#${usual}>\n` +
		`-# ${on.length === 0 ? "All off" : on.length === events.length ? "All on" : `${String(on.length)} of ${String(events.length)} on`}` +
		elsewhere(state, group)
	);
}

/** The events in a group that do not go where it goes. */
function elsewhere(state: On, group: AuditGroup): string {
	return auditEventsIn(group)
		.flatMap((event) => {
			const own = auditRouteOf(state.routes, event);
			return own === null ? [] : [`\n-# ${AUDIT_EVENT_LABELS[event].label} in <#${own}>`];
		})
		.join("");
}

export function scopeLabel(scope: AuditScope): string {
	return isAuditEvent(scope) ? AUDIT_EVENT_LABELS[scope].label : scope;
}

/** What a channel is used for, since one that was deleted has no name left to show. */
function usedFor(state: On, channelId: string): string {
	const scopes = state.routes.filter((route) => route.channelId === channelId).map(({ scope }) => scopeLabel(scope));
	return [...(state.channelId === channelId ? ["the main log"] : []), ...scopes].join(", ");
}

function problemLines(state: On, problems: AuditChannelProblem[], language: BotLanguage): string[] {
	const lines = problems.slice(0, MOST_PROBLEMS).map(({ channelId, gone, missing }) => {
		const lost = `Nothing arrives from ${usedFor(state, channelId)} until it is put right.`;
		return gone
			? `⚠️ The channel for ${usedFor(state, channelId)} has been deleted. Nothing arrives until you choose another.`
			: `⚠️ ${say(language, "iNeedIn", { channel: `<#${channelId}>`, permissions: permissionList(language, missing) })}. ${lost}`;
	});
	const more = problems.length - MOST_PROBLEMS;
	return more > 0 ? [...lines, `⚠️ ${String(more)} more channels have a problem too.`] : lines;
}

function actorWarning(state: On, language: BotLanguage): string[] {
	if (state.namesActor) return [];
	const needs = say(language, "iNeed", { permissions: permissionList(language, ["ViewAuditLog"]) });
	return [`⚠️ ${needs}. Without it, a post cannot say who made a change.`];
}

export function auditGroupPanel(
	state: AuditLogConfigResponse,
	group: AuditGroup,
	view: AuditPanelView,
): ContainerMessage {
	if (!isOn(state)) return offScreen(view);

	const events = auditEventsIn(group);
	const own = auditRouteOf(state.routes, group);
	const channelId = own ?? state.channelId;

	return drawn([
		text(
			`## ${GROUP_EMOJI[group]} ${group}\n` +
				`Posted in <#${channelId}>, ${own === null ? "the main channel" : "a channel of its own"}.` +
				elsewhere(state, group),
		),
		...noted(view),
		...problemsHere(state, [channelId, ...events.map((event) => auditChannelFor(state, event))], view),
		divider(),
		row(
			select({
				id: id(view, "events", group),
				placeholder: "All off. Choose which to log…",
				minValues: 0,
				maxValues: events.length,
				options: events.map((event) =>
					option({
						label: AUDIT_EVENT_LABELS[event].label,
						value: event,
						description: AUDIT_EVENT_LABELS[event].describes,
						selected: state.events.includes(event),
					}),
				),
			}),
		),
		row(channelSelect({ id: id(view, "route", group), placeholder: `Give ${group} a channel of its own…` })),
		row(
			select({
				id: id(view, "event", group),
				placeholder: "Give one event a channel of its own…",
				options: events.map((event) =>
					option({
						label: AUDIT_EVENT_LABELS[event].label,
						value: event,
						description:
							auditRouteOf(state.routes, event) === null ? "Goes where the group goes" : "Has a channel of its own",
					}),
				),
			}),
		),
		row(
			button({ id: id(view, "home"), label: "Back" }),
			button({ id: id(view, "unroute", group), label: "Use the main channel", disabled: own === null }),
		),
	]);
}

export function auditEventPanel(
	state: AuditLogConfigResponse,
	event: AuditEvent,
	view: AuditPanelView,
): ContainerMessage {
	if (!isOn(state)) return offScreen(view);

	const group = AUDIT_EVENT_GROUP[event];
	const own = auditRouteOf(state.routes, event);
	const channelId = auditChannelFor(state, event);
	const on = state.events.includes(event);
	const whose =
		own !== null
			? "a channel of its own"
			: auditRouteOf(state.routes, group) !== null
				? `the channel for ${group}`
				: "the main channel";

	return drawn([
		text(
			`## ${GROUP_EMOJI[group]} ${AUDIT_EVENT_LABELS[event].label}\n` +
				`${on ? "Posted" : "This is off. It would be posted"} in <#${channelId}>, ${whose}.\n` +
				`-# ${AUDIT_EVENT_LABELS[event].describes}`,
		),
		...noted(view),
		...problemsHere(state, [channelId], view),
		divider(),
		row(channelSelect({ id: id(view, "route", event), placeholder: "Give it a channel of its own…" })),
		row(
			button({ id: id(view, "group", group), label: `Back to ${group}` }),
			button({ id: id(view, "unroute", event), label: "Post it with its group", disabled: own === null }),
			button({
				id: id(view, on ? "mute" : "unmute", event),
				label: on ? "Turn this off" : "Turn this on",
				style: on ? ButtonStyle.Danger : ButtonStyle.Success,
			}),
		),
	]);
}

function problemsHere(state: On, channelIds: string[], { language }: AuditPanelView): ContainerPart[] {
	const here = state.problems.filter(({ channelId }) => channelIds.includes(channelId));
	return here.length === 0 ? [] : [text(problemLines(state, here, language).join("\n"))];
}

/** Asked only when there is something to lose, since turning it back on starts from one channel again. */
export function auditOffPanel(state: AuditLogConfigResponse, view: AuditPanelView): ContainerMessage {
	const count = state.routes.length;
	return drawn([
		text(
			"## Turn audit logging off?\n" +
				`Nothing is logged until you turn it on again, and the ${count === 1 ? "one channel" : `${String(count)} channels`} ` +
				"you gave to groups and events are forgotten.",
		),
		confirmRow(AUDIT_PANEL_ID, "off", view.ownerId),
	]);
}

/** The note a test leaves on the home screen: one line per channel, what went wrong first. */
export function auditTestNote({ results }: AuditLogTestResult): string {
	const [arrived, lost] = [results.filter(({ delivered }) => delivered), results.filter((one) => !one.delivered)];
	const lines = [...lost, ...arrived]
		.slice(0, MOST_RESULTS)
		.map(({ channelId, delivered, reason }) =>
			delivered ? `✅ <#${channelId}>` : `❌ <#${channelId}>: ${reason ?? "This channel has been deleted."}`,
		);
	const more = results.length - lines.length;

	return [
		`**The test reached ${String(arrived.length)} of ${String(results.length)}**`,
		...lines,
		...(more > 0 ? [`-# And ${String(more)} more`] : []),
	].join("\n");
}
