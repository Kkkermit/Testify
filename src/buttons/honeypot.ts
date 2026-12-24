import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { formValue, modalForm, pickedChannelId } from "@lib/discord";
import {
	applyHoneypot,
	HONEYPOT_PANEL_ID,
	honeypotPanel,
	readHoneypotOverview,
	repostHoneypotWarning,
	trapChannelGone,
} from "@lib/honeypot";
import { recordsSettings } from "@lib/settings";
import {
	HONEYPOT_CLEANUP_HOURS,
	HONEYPOT_LIMITS,
	type HoneypotOverview,
	type HoneypotPatch,
	isHoneypotExempt,
	sanitiseText,
} from "@testify/shared";

export default recordsSettings(
	["honeypot.update"],
	defineButton({
		id: HONEYPOT_PANEL_ID,
		ownerOnly: true,

		async run(interaction, context) {
			const guild = interaction.guild;
			if (guild === null) return;

			const permissions = interaction.memberPermissions;
			if (
				permissions?.has(PermissionFlagsBits.ManageGuild) !== true ||
				!permissions.has(PermissionFlagsBits.BanMembers)
			) {
				throw new UserFacingError("You need Manage Server and Ban Members to change the honeypot.");
			}

			const ownerId = interaction.user.id;
			const show = async (trap: HoneypotOverview, note: string): Promise<void> => {
				const channelGone = trapChannelGone(guild, trap.channelId);
				await interaction.editReply(honeypotPanel(trap, ownerId, { channelGone, note }));
			};

			if (interaction.isButton() && context.action === "message") {
				const { message } = await readHoneypotOverview(guild);
				await interaction.showModal(
					modalForm({
						id: HONEYPOT_PANEL_ID,
						action: "save-message",
						args: [ownerId],
						title: "The warning in the channel",
						fields: [
							{
								id: "message",
								label: "What it says; empty for the usual warning",
								paragraph: true,
								required: false,
								maxLength: HONEYPOT_LIMITS.maxMessage,
								value: message,
							},
						],
					}),
				);
				return;
			}

			// Checking a channel reads its messages, which can take longer than Discord waits for an answer.
			await interaction.deferUpdate();

			if (interaction.isButton() && context.action === "repost") {
				await show(await repostHoneypotWarning(guild), "The warning is posted again.");
				return;
			}

			let patch: HoneypotPatch;
			let note: string;

			if (interaction.isModalSubmit() && context.action === "save-message") {
				patch = { message: sanitiseText(formValue(interaction, "message")) };
				note = "The warning is saved.";
			} else if (interaction.isChannelSelectMenu() && context.action === "channel") {
				const channelId = interaction.values.length === 0 ? null : await pickedChannelId(interaction, guild);
				patch = { channelId };
				note = channelId === null ? "There is no trap channel now, so it is off." : `The trap is <#${channelId}>.`;
			} else if (interaction.isStringSelectMenu() && context.action === "exempt") {
				const [chosen = ""] = interaction.values;
				if (!isHoneypotExempt(chosen)) return;
				patch = { exemptPermission: chosen };
				note = "Who may post there is saved.";
			} else if (interaction.isStringSelectMenu() && context.action === "cleanup") {
				const cleanupHours = HONEYPOT_CLEANUP_HOURS.find((hours) => String(hours) === interaction.values[0]);
				if (cleanupHours === undefined) return;
				patch = { cleanupHours };
				note = "How much is deleted is saved.";
			} else if (interaction.isButton() && (context.action === "on" || context.action === "off")) {
				const enabled = context.action === "on";
				const { enabled: already } = await readHoneypotOverview(guild);
				patch = { enabled };
				if (already === enabled) note = `The honeypot is already ${enabled ? "on" : "off"}.`;
				else if (enabled) note = "The honeypot is on, and its warning is posted.";
				else note = "The honeypot is off, and its warning is taken down.";
			} else {
				return;
			}

			await show(await applyHoneypot(guild, patch, ownerId), note);
		},
	}),
);
