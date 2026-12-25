import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { cannotPostRows, channelPicker, settingsScreen } from "@lib/settings/settingsScreen.util";
import { WELCOME_PANEL_ID } from "@lib/welcome/welcome.constants";
import { type WelcomeConfig } from "@lib/welcome/welcome.types";
import { PLACEHOLDER_LINE } from "@lib/welcome/welcome.util";
import { WELCOME_STYLES } from "@testify/shared";

/** Setting up the welcome system from one screen. */

interface WelcomePanelState {
	/** `null` before anything is configured. */
	config: WelcomeConfig | null;
	canSend?: boolean;
	note?: string;
}

const STYLE_LABELS = {
	text: "Plain message",
	embed: "Embed",
	card: "Image card",
} as const;

const STYLE_AS = { text: "a **plain message**", embed: "an **embed**", card: "an **image card**" } as const;

export function welcomePanel(
	state: WelcomePanelState,
	ownerId: string,
): ContainerMessage & { allowedMentions: { parse: [] } } {
	const { config } = state;
	const channel = channelPicker(WELCOME_PANEL_ID, "channel", ownerId, {
		label: "Greeting channel",
		hint: "Where the welcome is posted when someone joins.",
		placeholder: config === null ? "Greet new members in…" : "Move the greeting somewhere else…",
		channelId: config?.channelId ?? null,
	});
	const screen = {
		id: WELCOME_PANEL_ID,
		ownerId,
		category: "settings",
		title: "👋 Welcome messages",
		...(state.note !== undefined ? { note: state.note } : {}),
	} as const;

	if (config === null) {
		return withoutPings(
			settingsScreen({
				...screen,
				status:
					"Nobody is greeted yet. Pick a channel below and I will start.\n" +
					"-# You can change the wording and the look afterwards.",
				pickers: [channel],
			}),
		);
	}

	return withoutPings(
		settingsScreen({
			...screen,
			status: `New members are greeted in <#${config.channelId}> as ${STYLE_AS[config.style]}.`,
			rows: [
				...cannotPostRows(config.channelId, state.canSend !== false, "send messages, embed links and attach files"),
				{ label: "The message", value: `>>> ${config.message}`, action: { action: "edit", label: "Edit" } },
				...(config.style === "card"
					? [
							{
								label: "Background",
								value: config.hasBackground
									? "Your own picture. Upload another with `/welcome background`."
									: "The default gradient. Upload your own with `/welcome background`: a PNG or JPG, ideally 1024×400.",
								action: { action: "clear-bg", label: "Remove background", disabled: !config.hasBackground },
							},
						]
					: []),
			],
			pickers: [
				channel,
				{
					label: "Sent as",
					hint: "The image card is a picture with their name and avatar on it.",
					control: row(
						...WELCOME_STYLES.map((style) =>
							button({
								id: customId(WELCOME_PANEL_ID, "style", style, ownerId),
								label: STYLE_LABELS[style],
								style: config.style === style ? ButtonStyle.Primary : ButtonStyle.Secondary,
								disabled: config.style === style,
							}),
						),
					),
				},
			],
			actions: [
				{ action: "preview", label: "Preview" },
				{ action: "off", label: "Turn off", style: ButtonStyle.Danger },
			],
			footer: PLACEHOLDER_LINE,
		}),
	);
}
