import { customId } from "@core/button";
import { channelSelect, option, row, select } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { blockquote, discordTime, formatNumber, truncate } from "@lib/format/format.util";
import { HONEYPOT_PANEL_ID } from "@lib/honeypot/honeypot.constants";
import { type ScreenRow, settingsScreen, statusDot, switchAction } from "@lib/settings/settingsScreen.util";
import {
	HONEYPOT_CLEANUP_HOURS,
	HONEYPOT_EXEMPT,
	HONEYPOT_LIMITS,
	type HoneypotExempt,
	honeypotExemptions,
	type HoneypotOverview,
} from "@testify/shared";

const EXEMPT_NAMES: Record<HoneypotExempt, string> = {
	ManageMessages: "Manage Messages",
	ModerateMembers: "Moderate Members",
	KickMembers: "Kick Members",
	BanMembers: "Ban Members",
	ManageGuild: "Manage Server",
	Administrator: "Administrator",
};

const PREVIEW = 300;

const DAY_HOURS = 24;

export function cleanupWords(hours: number): string {
	if (hours === 1) return "the last hour";
	return hours <= DAY_HOURS ? `the last ${String(hours)} hours` : `the last ${String(hours / DAY_HOURS)} days`;
}

function exemptWords(exempt: HoneypotExempt): string {
	const [, ...stronger] = honeypotExemptions(exempt).map((permission) => EXEMPT_NAMES[permission]);
	return stronger.length === 0 ? "Nobody else, apart from the owner" : `Or ${stronger.join(", ")}`;
}

/** Each thing stopping the trap from working, with what puts it right. */
function problems(trap: HoneypotOverview, channelGone: boolean): ScreenRow[] {
	const rows: ScreenRow[] = [];
	if (!trap.canBan) rows.push({ label: "⚠️ I cannot remove anybody", value: "Give me the Ban Members permission." });
	if (channelGone) {
		rows.push({ label: "⚠️ The trap channel has been deleted", value: "Pick another one below." });
	} else if (trap.channelId !== null) {
		if (!trap.canPost) {
			rows.push({
				label: "⚠️ I cannot post the warning there",
				value: "Let me see that channel and send messages in it.",
			});
		}
		if (!trap.isOpen) {
			rows.push({
				label: "⚠️ Nobody could fall for it",
				value: "Let @everyone see that channel and send messages in it.",
			});
		}
		if (trap.enabled && trap.canPost && !trap.warningPosted) {
			rows.push({
				label: "⚠️ The warning has been deleted",
				value: "Press **Post the warning again**, so members know not to post there.",
			});
		}
	}
	if (!trap.canInvite) {
		rows.push({
			label: "⚠️ I cannot invite people back",
			value: "Give me Create Invite in a channel @everyone can see, such as your rules channel.",
		});
	}
	return rows;
}

function caughtWords({ caught, lastCaughtAt }: HoneypotOverview): string {
	if (caught === 0) return "Nobody yet.";
	const last = lastCaughtAt === null ? "" : `, the last ${discordTime(new Date(lastCaughtAt), "R")}`;
	return `**${formatNumber(caught)}** ${caught === 1 ? "person" : "people"}${last}.`;
}

export function honeypotPanel(
	trap: HoneypotOverview,
	ownerId: string,
	{ channelGone = false, note }: { channelGone?: boolean; note?: string } = {},
): ContainerMessage & { allowedMentions: { parse: [] } } {
	const status =
		trap.channelId === null
			? `${statusDot(false)} — pick a trap channel below, then turn it on.`
			: trap.enabled
				? `${statusDot(true)} — anybody who posts in <#${trap.channelId}> is removed.`
				: `${statusDot(false)} — posting in <#${trap.channelId}> does nothing yet.`;

	return withoutPings(
		settingsScreen({
			id: HONEYPOT_PANEL_ID,
			ownerId,
			category: "moderation",
			title: "🍯 Honeypot",
			status,
			...(note !== undefined ? { note } : {}),
			rows: [
				{ label: "Caught so far", value: caughtWords(trap) },
				{
					label: "The warning in the channel",
					value: blockquote(truncate(trap.message, PREVIEW)),
					action: { action: "message", label: "Edit" },
				},
				...problems(trap, channelGone),
			],
			pickers: [
				{
					label: "Trap channel",
					hint: "Make a new channel for it. One that members already use is refused.",
					control: row(
						channelSelect({
							id: customId(HONEYPOT_PANEL_ID, "channel", ownerId),
							placeholder: "Channel nobody should post in…",
							minValues: 0,
							...(trap.channelId === null || channelGone ? {} : { defaultChannelIds: [trap.channelId] }),
						}),
					),
				},
				{
					label: "Who may post there",
					hint: "Members with this permission, or a more powerful one, are left alone.",
					control: row(
						select({
							id: customId(HONEYPOT_PANEL_ID, "exempt", ownerId),
							options: HONEYPOT_EXEMPT.map((permission) =>
								option({
									label: EXEMPT_NAMES[permission],
									value: permission,
									description: exemptWords(permission),
									selected: permission === trap.exemptPermission,
								}),
							),
						}),
					),
				},
				{
					label: "Messages to delete",
					hint: "How much of what they posted anywhere in the server goes with them.",
					control: row(
						select({
							id: customId(HONEYPOT_PANEL_ID, "cleanup", ownerId),
							options: HONEYPOT_CLEANUP_HOURS.map((hours) =>
								option({
									label: `From ${cleanupWords(hours)}`,
									value: String(hours),
									selected: hours === trap.cleanupHours,
								}),
							),
						}),
					),
				},
			],
			actions: [
				// Says which it wants, so a second manager's press, or one on an old panel, cannot undo the first.
				{ ...switchAction(trap.enabled, trap.channelId !== null), action: trap.enabled ? "off" : "on" },
				{ action: "repost", label: "Post the warning again", disabled: !trap.enabled },
			],
			footer: `Whoever posts there is banned and unbanned at once, and sent an invite back that works once within ${String(HONEYPOT_LIMITS.inviteDays)} days. Bots and webhooks are ignored.`,
		}),
	);
}
