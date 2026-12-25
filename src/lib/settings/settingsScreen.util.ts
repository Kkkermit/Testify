import { ButtonStyle, type ChannelType } from "discord.js";
import { type Category } from "@config/categories";
import { customId } from "@core/button";
import { button, channelSelect, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";

/** The house style for a V2 settings panel: title, status, note, rows with their controls, pickers, then actions. */

export interface ScreenAction {
	/** Becomes the action part of the custom ID. */
	action: string;
	label: string;
	style?: ButtonStyle;
	emoji?: string;
	disabled?: boolean;
	/** Extra arguments before the owner ID. */
	args?: (string | number)[];
}

/** The on and off switch; `ready` false keeps it from turning on before the feature has anywhere to work. */
export function switchAction(enabled: boolean, ready?: boolean): ScreenAction {
	return {
		action: "toggle",
		label: enabled ? "Turn off" : "Turn on",
		style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
		...(ready === undefined ? {} : { disabled: !enabled && !ready }),
	};
}

/** A select menu with a caption above it. */
interface ScreenPicker {
	label: string;
	/** A line of smaller text under the label. */
	hint?: string;
	control: ContainerPart;
}

/** A channel menu under its caption, showing the one chosen; `optional` lets it be cleared again. */
export function channelPicker(
	id: string,
	action: string,
	ownerId: string,
	picker: {
		label: string;
		hint: string;
		placeholder: string;
		channelId: string | null;
		channelTypes?: ChannelType[];
		optional?: boolean;
	},
): ScreenPicker {
	return {
		label: picker.label,
		hint: picker.hint,
		control: row(
			channelSelect({
				id: customId(id, action, ownerId),
				placeholder: picker.placeholder,
				...(picker.channelTypes === undefined ? {} : { channelTypes: picker.channelTypes }),
				...(picker.optional === true ? { minValues: 0 } : {}),
				...(picker.channelId === null ? {} : { defaultChannelIds: [picker.channelId] }),
			}),
		),
	};
}

export interface ScreenRow {
	label: string;
	value: string;
	/** The control that changes this row, rendered beside it. */
	action?: ScreenAction;
}

interface SettingsScreenOptions {
	id: string;
	ownerId: string;
	category: Category;
	title: string;
	status: string;
	note?: string;
	rows?: ScreenRow[];
	/** Pre-built select rows, which only the caller knows how to fill. */
	pickers?: ScreenPicker[];
	actions?: ScreenAction[];
	footer?: string;
}

function control(id: string, action: ScreenAction, ownerId: string): string {
	return customId(id, action.action, ...(action.args ?? []), ownerId);
}

function toButton(id: string, action: ScreenAction, ownerId: string): ReturnType<typeof button> {
	return button({
		id: control(id, action, ownerId),
		label: action.label,
		...(action.style !== undefined ? { style: action.style } : {}),
		...(action.emoji !== undefined ? { emoji: action.emoji } : {}),
		...(action.disabled !== undefined ? { disabled: action.disabled } : {}),
	});
}

export function settingsScreen(options: SettingsScreenOptions): ContainerMessage {
	const parts: ContainerPart[] = [text(`## ${options.title}\n${options.status}`)];
	if (options.note !== undefined) parts.push(text(`-# ${options.note}`));

	const rows = options.rows ?? [];
	if (rows.length > 0) {
		parts.push(divider());

		for (const entry of rows) {
			const line = `**${entry.label}**\n${entry.value}`;

			parts.push(
				entry.action === undefined
					? text(line)
					: sectionWithButton(line, toButton(options.id, entry.action, options.ownerId)),
			);
		}
	}

	const pickers = options.pickers ?? [];
	if (pickers.length > 0) {
		parts.push(divider());

		for (const [index, picker] of pickers.entries()) {
			if (index > 0) parts.push(divider({ spacer: true }));

			parts.push(text(`**${picker.label}**${picker.hint === undefined ? "" : `\n-# ${picker.hint}`}`), picker.control);
		}
	}

	const actions = options.actions ?? [];
	if (actions.length > 0) {
		parts.push(divider());

		for (let index = 0; index < actions.length; index += 5) {
			parts.push(
				row(...actions.slice(index, index + 5).map((action) => toButton(options.id, action, options.ownerId))),
			);
		}
	}

	if (options.footer !== undefined) parts.push(text(`-# ${options.footer}`));

	return containerMessage(container({ category: options.category, parts }));
}

export function statusDot(enabled: boolean): string {
	return enabled ? "🟢 On" : "🔴 Off";
}

/** What a feature posting in one channel says of itself: on, off with nowhere to post, or off. */
export function postingStatus(
	place: { enabled: boolean; channelId: string | null },
	on: (channel: string) => string,
	off: string,
): string {
	if (place.enabled) return `${statusDot(true)} — ${on(channelValue(place.channelId))}`;
	return `${statusDot(false)} — ${place.channelId === null ? "pick a channel below, then turn it on." : off}`;
}

/** The warning under a channel the bot has lost its way into, and nothing while it can post there. */
export function cannotPostRows(channelId: string | null, canSend: boolean, needs = "send messages"): ScreenRow[] {
	if (channelId === null || canSend) return [];
	return [{ label: "⚠️ I cannot post there", value: `Let me ${needs} in that channel, or pick another.` }];
}

export function channelValue(channelId: string | null | undefined): string {
	return channelId === null || channelId === undefined ? "_Not set_" : `<#${channelId}>`;
}

export function roleValue(roleIds: readonly string[]): string {
	return roleIds.length === 0 ? "_None_" : roleIds.map((id) => `<@&${id}>`).join(" ");
}
