import { ButtonStyle } from "discord.js";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { TREASURE_PANEL_ID } from "@lib/economy/economy.constants";
import { formatDuration, formatNumber } from "@lib/format/format.util";
import { settingsScreen, statusDot, switchAction } from "@lib/settings/settingsScreen.util";
import { type TreasureSettings } from "@testify/shared";

const range = (min: number, max: number): string => `${formatNumber(min)}–${formatNumber(max)}`;

export function treasurePanel(settings: TreasureSettings, ownerId: string): ContainerMessage {
	return settingsScreen({
		id: TREASURE_PANEL_ID,
		ownerId,
		category: "economy",
		title: "⚙️ Treasure drops",
		status: statusDot(settings.enabled),
		note: settings.configured
			? "Random money drops in chat."
			: "Not set up yet. These are the defaults. Press **Turn on** to switch drops on.",
		rows: [
			{
				label: "Messages between drops",
				value: range(settings.minMessages, settings.maxMessages),
				action: { action: "edit-messages", label: "Change" },
			},
			{
				label: "Drop size",
				value: range(settings.minAmount, settings.maxAmount),
				action: { action: "edit-amount", label: "Change" },
			},
			{
				label: "Cooldown",
				value: formatDuration(settings.cooldownMs),
				action: { action: "edit-cooldown", label: "Change" },
			},
		],
		actions: [switchAction(settings.enabled), { action: "reset", label: "Reset to defaults" }],
	});
}

export function treasureResetPanel(ownerId: string): ContainerMessage {
	return settingsScreen({
		id: TREASURE_PANEL_ID,
		ownerId,
		category: "economy",
		title: "⚙️ Reset treasure drops?",
		status: "Every number goes back to its default. Whether drops are on stays as it is.",
		actions: [
			{ action: "reset-yes", label: "Reset", style: ButtonStyle.Danger },
			{ action: "reset-no", label: "Cancel" },
		],
	});
}
