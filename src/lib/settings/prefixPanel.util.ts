import { instanceConfig } from "@config/instance";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { inlineCode } from "@lib/format/format.util";
import { PREFIX_LIMITS, PREFIX_PANEL_ID } from "@lib/settings/settings.constants";
import { type PrefixPanelState } from "@lib/settings/settings.types";
import { settingsScreen, statusDot, switchAction } from "@lib/settings/settingsScreen.util";
import { sanitiseText } from "@testify/shared";

/** The prefix for text commands, from one screen rather than four subcommands. */

/** A prefix with a space in it can never match, and one that is only whitespace would match every message. */
export function checkPrefix(raw: string): { ok: true; value: string } | { ok: false; reason: string } {
	const value = sanitiseText(raw);

	if (value.length === 0) return { ok: false, reason: "The prefix cannot be empty." };
	if (value.length > PREFIX_LIMITS.maxLength) {
		return { ok: false, reason: `Keep it to ${PREFIX_LIMITS.maxLength} characters or fewer.` };
	}
	if (/\s/.test(value)) return { ok: false, reason: "A prefix cannot contain spaces — nothing would ever match it." };

	return { ok: true, value };
}

export function prefixPanel(state: PrefixPanelState, ownerId: string): ContainerMessage {
	return settingsScreen({
		id: PREFIX_PANEL_ID,
		ownerId,
		category: "settings",
		title: "⌨️ Text command prefix",
		status: state.isEnabled
			? `Members can run commands with ${inlineCode(`${state.prefix}help`)} as well as \`/help\`.`
			: "Text commands are off here. Slash commands still work.",
		...(state.note !== undefined ? { note: state.note } : {}),
		rows: [
			{ label: "Prefix", value: inlineCode(state.prefix), action: { action: "edit", label: "Change" } },
			{ label: "Text commands", value: statusDot(state.isEnabled) },
		],
		actions: [
			switchAction(state.isEnabled),
			{
				action: "reset",
				label: `Reset to ${instanceConfig().defaultPrefix}`,
				disabled: state.prefix === instanceConfig().defaultPrefix,
			},
		],
		footer: "Mentioning the bot works as a prefix too, whatever this is set to.",
	});
}
