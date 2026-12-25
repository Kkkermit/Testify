import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { type StoredVerifyConfig } from "@database/repositories/verificationRepository";
import { roleSelect, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { formatNumber, truncate } from "@lib/format/format.util";
import { VERIFY_PANEL_ID } from "@lib/settings/settings.constants";
import { type VerifyConfig } from "@lib/settings/settings.types";
import { channelPicker, channelValue, settingsScreen } from "@lib/settings/settingsScreen.util";
import { VERIFY_LIMITS } from "@testify/shared";

/** Setting up verification, as one screen rather than a command with three required options. */

export const DEFAULT_VERIFY_MESSAGE = "Press the button below to verify yourself and unlock the rest of the server.";

type NotAlwaysStored = "message" | "channelId" | "roleId" | "messageId";
export type StoredVerifySettings = Omit<StoredVerifyConfig, NotAlwaysStored> &
	Partial<Pick<StoredVerifyConfig, NotAlwaysStored>>;

export function normaliseVerify(settings: StoredVerifySettings | null): VerifyConfig {
	if (settings === null) {
		return { channelId: null, roleId: null, messageId: null, message: DEFAULT_VERIFY_MESSAGE, verifiedCount: 0 };
	}

	return {
		channelId: settings.channelId ?? null,
		roleId: settings.roleId ?? null,
		messageId: settings.messageId ?? null,
		// `?? ""` would render an empty panel, so a blank stored value falls back too.
		message: settings.message === undefined || settings.message === "" ? DEFAULT_VERIFY_MESSAGE : settings.message,
		verifiedCount: settings.verifiedCount,
	};
}

interface VerifyPanelState {
	config: VerifyConfig;
	/** True when the bot cannot hand out the chosen role, so the panel can say so. */
	roleTooHigh?: boolean;
	note?: string;
}

/** Everything needed before the public panel is worth posting. */
export function isReady(config: VerifyConfig): boolean {
	return config.channelId !== null && config.roleId !== null;
}

function verifyStatus(config: VerifyConfig): string {
	if (!isReady(config)) {
		const missing = [
			config.channelId === null ? "a channel" : null,
			config.roleId === null ? "a role to grant" : null,
		].filter((part): part is string => part !== null);

		return (
			`Not set up yet — still needs ${missing.join(" and ")}.\n` +
			"-# New members press a button, type a short code, and get the role."
		);
	}

	const posted = config.messageId === null ? "Not posted yet." : "The panel is posted.";

	return (
		`Members verify in ${channelValue(config.channelId)} and are given <@&${config.roleId}>.\n` +
		`-# ${posted} **${formatNumber(config.verifiedCount)}** verified so far.`
	);
}

export function verifyPanel(state: VerifyPanelState, ownerId: string): ContainerMessage {
	const { config } = state;
	const ready = isReady(config);

	return settingsScreen({
		id: VERIFY_PANEL_ID,
		ownerId,
		category: "settings",
		title: "🛡️ Verification",
		status: verifyStatus(config),
		...(state.note !== undefined ? { note: state.note } : {}),
		rows: [
			// The setup would look complete while every verification failed at the last step.
			...(state.roleTooHigh === true
				? [
						{
							label: "⚠️ That role sits above mine",
							value: "I cannot give it to anyone. Move my role higher in Server Settings → Roles, or pick a lower one.",
						},
					]
				: []),
			{
				label: "The panel says",
				value: `>>> ${truncate(config.message, VERIFY_LIMITS.maxMessage)}`,
				action: { action: "edit", label: "Edit" },
			},
		],
		pickers: [
			channelPicker(VERIFY_PANEL_ID, "channel", ownerId, {
				label: "Panel channel",
				hint: "Where members find the Verify button.",
				placeholder: "Post the verification panel in…",
				channelId: config.channelId,
			}),
			{
				label: "Verified role",
				hint: "Given the moment someone passes.",
				control: row(
					roleSelect({
						id: customId(VERIFY_PANEL_ID, "role", ownerId),
						placeholder: "Give this role once verified…",
						...(config.roleId !== null ? { defaultRoleIds: [config.roleId] } : {}),
					}),
				),
			},
		],
		actions: [
			{
				action: "post",
				label: config.messageId === null ? "Post the panel" : "Update the panel",
				style: ButtonStyle.Success,
				disabled: !ready,
			},
			{
				action: "off",
				label: "Turn off",
				style: ButtonStyle.Danger,
				disabled: !ready && config.messageId === null,
			},
		],
	});
}
