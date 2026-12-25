import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import {
	cannotPostRows,
	channelPicker,
	postingStatus,
	settingsScreen,
	switchAction,
} from "@lib/settings/settingsScreen.util";
import { GOODBYE_PANEL_ID } from "@lib/welcome/welcome.constants";
import { PLACEHOLDER_LINE } from "@lib/welcome/welcome.util";
import { type GoodbyeSettings } from "@testify/shared";

const STYLE_LABELS = { text: "Plain message", embed: "Embed" } as const;

export function goodbyePanel(
	settings: GoodbyeSettings,
	ownerId: string,
	note?: string,
): ContainerMessage & { allowedMentions: { parse: [] } } {
	return withoutPings(
		settingsScreen({
			id: GOODBYE_PANEL_ID,
			ownerId,
			category: "settings",
			title: "👋 Goodbye messages",
			status: postingStatus(
				settings,
				(channel) => `a goodbye is posted in ${channel} when somebody leaves.`,
				"nobody is said goodbye to yet.",
			),
			...(note !== undefined ? { note } : {}),
			rows: [
				{ label: "The message", value: `>>> ${settings.message}`, action: { action: "edit", label: "Edit" } },
				{
					label: "Sent as",
					value: STYLE_LABELS[settings.style],
					action: {
						action: "style",
						label: settings.style === "text" ? "Use an embed" : "Use a plain message",
						args: [settings.style === "text" ? "embed" : "text"],
					},
				},
				...cannotPostRows(settings.channelId, settings.canSend, "send messages and embed links"),
			],
			pickers: [
				channelPicker(GOODBYE_PANEL_ID, "channel", ownerId, {
					label: "Posted in",
					hint: "Where the goodbye goes when somebody leaves the server.",
					placeholder: "Channel for goodbyes…",
					channelId: settings.channelId,
				}),
			],
			actions: [{ action: "preview", label: "Preview" }, switchAction(settings.enabled, settings.channelId !== null)],
			footer: `${PLACEHOLDER_LINE} Nobody is pinged, because the member has already left.`,
		}),
	);
}
