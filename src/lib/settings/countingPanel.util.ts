import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { channelSelect, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { formatNumber } from "@lib/format/format.util";
import { COUNTING_PANEL_ID } from "@lib/settings/settings.constants";
import { type CountingPanelState } from "@lib/settings/settings.types";
import { channelValue, settingsScreen } from "@lib/settings/settingsScreen.util";

/** The counting game, configured from one screen rather than four subcommands. */

export function countingPanel(state: CountingPanelState, ownerId: string): ContainerMessage {
	const off = state.channelId === null;

	return settingsScreen({
		id: COUNTING_PANEL_ID,
		ownerId,
		category: "settings",
		title: "🔢 Counting",
		status: off
			? "Not running yet. Pick a channel and members can start counting from **1**."
			: `Members are counting in ${channelValue(state.channelId)}.`,
		...(state.note !== undefined ? { note: state.note } : {}),
		rows: off
			? []
			: [
					{ label: "Next number", value: formatNumber(state.count + 1), action: { action: "reset", label: "Reset" } },
					{
						label: "Goal",
						value: formatNumber(state.goal),
						action: { action: "goal", label: "Change" },
					},
					...(state.canPost
						? []
						: [
								{
									label: "⚠️ I cannot answer there",
									value: "Let me send messages, embed links and add reactions in that channel, or pick another.",
								},
							]),
				],
		pickers: [
			{
				label: "Counting channel",
				hint: "Where members count. Moving it keeps the current number.",
				control: row(
					channelSelect({
						id: customId(COUNTING_PANEL_ID, "channel", ownerId),
						placeholder: off ? "Count in…" : "Move counting somewhere else…",
						...(state.channelId !== null ? { defaultChannelIds: [state.channelId] } : {}),
					}),
				),
			},
		],
		actions: [{ action: "off", label: "Turn off", style: ButtonStyle.Danger, disabled: off }],
		footer: "Nobody may count twice in a row, and a wrong number puts everyone back to 1.",
	});
}
