import { type StoredStanding } from "@database/repositories/inviteRepository";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { formatNumber } from "@lib/format/format.util";
import { INVITE_SETTINGS_ID } from "@lib/invites/invites.constants";
import {
	cannotPostRows,
	channelPicker,
	settingsScreen,
	statusDot,
	switchAction,
} from "@lib/settings/settingsScreen.util";
import { type InviteSettings } from "@testify/shared";

/** `/invites settings`: the switch and where each join is announced, applied on the press. */
export function inviteSettingsPanel(settings: InviteSettings, ownerId: string, note?: string): ContainerMessage {
	const status = !settings.canRead
		? `${statusDot(false)} — I need the Manage Server permission to see which invite each member used.`
		: settings.enabled
			? `${statusDot(true)} — each new member's invite is recorded${settings.logChannelId === null ? "." : `, and announced in <#${settings.logChannelId}>.`}`
			: `${statusDot(false)} — joins are not being recorded.`;

	return settingsScreen({
		id: INVITE_SETTINGS_ID,
		ownerId,
		category: "community",
		title: "📨 Invite tracking",
		status,
		...(note !== undefined ? { note } : {}),
		rows: cannotPostRows(settings.logChannelId, settings.canSend),
		pickers: [
			channelPicker(INVITE_SETTINGS_ID, "channel", ownerId, {
				label: "Announce joins in",
				hint: "Optional. Each join says whose invite it was. Nobody is pinged.",
				placeholder: "No announcements",
				channelId: settings.logChannelId,
				optional: true,
			}),
		],
		actions: [switchAction(settings.enabled, settings.canRead)],
		footer: "Counting starts when it is turned on; members who joined before then are not counted.",
	});
}

/** One line per inviter on `/invites top`, ranked by the members who stayed. */
export function standingLines(top: readonly StoredStanding[], nameOf: (userId: string) => string): string {
	if (top.length === 0) return "Nobody has brought anybody in yet, as far as I have seen.";

	return top
		.map(
			(standing, index) =>
				`**${String(index + 1)}.** ${nameOf(standing.inviterId)} — ${formatNumber(standing.joins - standing.left)} still here, ${formatNumber(standing.left)} left`,
		)
		.join("\n");
}
