import { type ActionRowBuilder, ButtonStyle, type MessageActionRowComponentBuilder } from "discord.js";
import { type Category } from "@config/categories";
import { customId } from "@core/button";
import { button, row } from "@lib/discord/components.util";
import { type RenderedScreen } from "@lib/discord/discord.types";
import { embed } from "@lib/discord/embeds.util";

/** A config screen: current values on the left, one button per editable field. */

interface SettingsField {
	label: string;
	value: string;
}

interface SettingsAction {
	/** Becomes the action part of the custom ID. */
	action: string;
	label: string;
	style?: ButtonStyle;
}

interface SettingsPanelOptions {
	id: string;
	category: Category;
	title: string;
	description?: string;
	fields: SettingsField[];
	/** Up to five per row; they are wrapped automatically. */
	actions: SettingsAction[];
}

export function settingsPanel(options: SettingsPanelOptions): RenderedScreen {
	const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

	for (let index = 0; index < options.actions.length; index += 5) {
		rows.push(
			row(
				...options.actions.slice(index, index + 5).map((action) =>
					button({
						id: customId(options.id, action.action),
						label: action.label,
						style: action.style ?? ButtonStyle.Secondary,
					}),
				),
			),
		);
	}

	return {
		embeds: [
			embed({
				category: options.category,
				title: options.title,
				...(options.description !== undefined ? { description: options.description } : {}),
				fields: options.fields.map((field) => ({ name: field.label, value: field.value, inline: true })),
			}),
		],
		components: rows,
	};
}

export function statusValue(enabled: boolean): string {
	return enabled ? "🟢 Enabled" : "🔴 Disabled";
}

export function parseWholeNumber(
	raw: string,
	label: string,
	bounds: { min: number; max: number },
): { ok: true; value: number } | { ok: false; reason: string } {
	const value = Number(raw.trim().replace(/[,_\s]/g, ""));

	if (!Number.isInteger(value)) return { ok: false, reason: `**${label}** has to be a whole number.` };
	if (value < bounds.min || value > bounds.max) {
		return { ok: false, reason: `**${label}** has to be between ${bounds.min} and ${bounds.max}.` };
	}

	return { ok: true, value };
}

/** A pair of fields read as one range, with every problem named at once so the form can be fixed in one go. */
export function parseRange(
	raw: { min: string; max: string },
	labels: { min: string; max: string; order: string },
	bounds: { min: number; max: number },
): { ok: true; min: number; max: number } | { ok: false; problems: string[] } {
	const min = parseWholeNumber(raw.min, labels.min, bounds);
	const max = parseWholeNumber(raw.max, labels.max, bounds);

	if (!min.ok || !max.ok) {
		return { ok: false, problems: [min, max].flatMap((part) => (part.ok ? [] : [part.reason])) };
	}
	if (min.value > max.value) return { ok: false, problems: [labels.order] };

	return { ok: true, min: min.value, max: max.value };
}
