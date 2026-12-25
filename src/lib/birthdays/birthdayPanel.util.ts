import { BIRTHDAY_PANEL_ID } from "@lib/birthdays/birthdays.constants";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import {
	cannotPostRows,
	channelPicker,
	postingStatus,
	settingsScreen,
	switchAction,
} from "@lib/settings/settingsScreen.util";
import { type BirthdaySettings } from "@testify/shared";

export function birthdaySettingsPanel(
	settings: BirthdaySettings,
	shared: number,
	ownerId: string,
	note?: string,
): ContainerMessage & { allowedMentions: { parse: [] } } {
	return withoutPings(
		settingsScreen({
			id: BIRTHDAY_PANEL_ID,
			ownerId,
			category: "settings",
			title: "🎂 Birthdays",
			status: postingStatus(
				settings,
				(channel) => `birthdays are posted in ${channel} on the day.`,
				"no birthdays are posted yet.",
			),
			...(note !== undefined ? { note } : {}),
			rows: [
				{ label: "The message", value: `>>> ${settings.message}`, action: { action: "edit", label: "Edit" } },
				{
					label: "Shared with this server",
					value: `${String(shared)} ${shared === 1 ? "member" : "members"}, each by running \`/birthday set\` here.`,
				},
				...cannotPostRows(settings.channelId, settings.canSend),
			],
			pickers: [
				channelPicker(BIRTHDAY_PANEL_ID, "channel", ownerId, {
					label: "Posted in",
					hint: "Where a birthday is posted, on the day, in UTC.",
					placeholder: "Channel for birthdays…",
					channelId: settings.channelId,
				}),
			],
			actions: [switchAction(settings.enabled, settings.channelId !== null)],
			footer:
				"Placeholders: `{user}` mentions them, `{username}` names them, `{server}` is this server. Only the member is pinged, and never their age, which is not kept.",
		}),
	);
}
