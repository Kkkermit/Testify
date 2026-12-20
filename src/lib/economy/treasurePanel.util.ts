import { ButtonStyle } from "discord.js";
import { type RenderedScreen } from "@lib/discord/discord.types";
import { TREASURE_PANEL_ID } from "@lib/economy/economy.constants";
import { formatDuration, formatNumber } from "@lib/format/format.util";
import { settingsPanel, statusValue } from "@lib/settings/settingsPanel.util";
import { type TreasureSettings } from "@testify/shared";

export function treasurePanel(settings: TreasureSettings): RenderedScreen {
	return settingsPanel({
		id: TREASURE_PANEL_ID,
		category: "economy",
		title: "⚙️ Treasure drops — settings",
		description: settings.configured
			? "Random money drops in chat. Press a setting to change it."
			: "Not set up yet. These are the defaults — press **Turn on** to switch drops on.",
		fields: [
			{ name: "Status", value: statusValue(settings.enabled) },
			{ name: "Messages between drops", value: `${settings.minMessages}–${settings.maxMessages}` },
			{ name: "Drop size", value: `${formatNumber(settings.minAmount)}–${formatNumber(settings.maxAmount)}` },
			{ name: "Cooldown", value: formatDuration(settings.cooldownMs) },
		].map((field) => ({ label: field.name, value: field.value })),
		actions: [
			{
				action: "toggle",
				label: settings.enabled ? "Turn off" : "Turn on",
				style: settings.enabled ? ButtonStyle.Danger : ButtonStyle.Success,
			},
			{ action: "edit-messages", label: "Message range" },
			{ action: "edit-amount", label: "Drop size" },
			{ action: "edit-cooldown", label: "Cooldown" },
			{ action: "reset", label: "Reset to defaults" },
		],
	});
}
