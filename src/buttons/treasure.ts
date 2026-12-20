import { MessageFlags, PermissionFlagsBits } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { saveTreasureConfig } from "@database/repositories/treasureRepository";
import { confirmRow, errorEmbed, modalForm, type RenderedScreen, warningEmbed } from "@lib/discord";
import { readTreasure, resetTreasure, TREASURE_PANEL_ID, treasurePanel } from "@lib/economy";
import { parseRange, parseWholeNumber, recordsSettings } from "@lib/settings";
import { TREASURE_LIMITS, type TreasureSettings } from "@testify/shared";

/** The panel's shape carries `configured`, which is not a stored column. */
function toStored(
	settings: TreasureSettings,
): Omit<TreasureSettings, "enabled" | "configured"> & { isEnabled: boolean } {
	const { configured: _configured, enabled, ...rest } = settings;

	return { ...rest, isEnabled: enabled };
}

async function render(guildId: string): Promise<RenderedScreen> {
	return treasurePanel(await readTreasure(guildId));
}

export default recordsSettings(
	["treasure.update"],
	defineButton({
		id: TREASURE_PANEL_ID,

		async run(interaction, context) {
			if (interaction.guild === null) return;
			const guildId = interaction.guild.id;

			if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) !== true) {
				throw new UserFacingError("You need the Manage Server permission to change these settings.");
			}

			const current = await readTreasure(guildId);

			if (interaction.isButton()) {
				switch (context.action) {
					case "toggle":
						await saveTreasureConfig(guildId, {
							...toStored(current),
							isEnabled: !current.enabled,
							lastModifiedBy: interaction.user.id,
						});
						await interaction.update(await render(guildId));
						return;

					case "edit-messages":
						await interaction.showModal(
							modalForm({
								id: TREASURE_PANEL_ID,
								action: "save-messages",
								title: "Messages between drops",
								fields: [
									{ id: "min", label: "Fewest messages", value: String(current.minMessages) },
									{ id: "max", label: "Most messages", value: String(current.maxMessages) },
								],
							}),
						);
						return;

					case "edit-amount":
						await interaction.showModal(
							modalForm({
								id: TREASURE_PANEL_ID,
								action: "save-amount",
								title: "Drop size",
								fields: [
									{ id: "min", label: "Smallest drop", value: String(current.minAmount) },
									{ id: "max", label: "Largest drop", value: String(current.maxAmount) },
								],
							}),
						);
						return;

					case "edit-cooldown":
						await interaction.showModal(
							modalForm({
								id: TREASURE_PANEL_ID,
								action: "save-cooldown",
								title: "Cooldown",
								fields: [
									{
										id: "minutes",
										label: "Minutes between drops",
										value: String(Math.round(current.cooldownMs / MINUTE_MS)),
									},
								],
							}),
						);
						return;

					case "reset":
						await interaction.update({
							embeds: [
								warningEmbed("Put every treasure setting back to its default? Whether drops are on stays as it is."),
							],
							components: [confirmRow(TREASURE_PANEL_ID, "reset", interaction.user.id)],
						});
						return;

					case "reset-yes":
						await resetTreasure(guildId, interaction.user.id);
						await interaction.update(await render(guildId));
						return;

					case "reset-no":
						await interaction.update(await render(guildId));
						return;

					default:
						return;
				}
			}

			if (!interaction.isModalSubmit()) return;

			const fields = interaction.fields;
			const problems: string[] = [];
			const next: TreasureSettings = { ...current };

			if (context.action === "save-messages" || context.action === "save-amount") {
				const messages = context.action === "save-messages";
				const range = parseRange(
					{ min: fields.getTextInputValue("min"), max: fields.getTextInputValue("max") },
					messages
						? { min: "Fewest messages", max: "Most messages", order: "The fewest cannot be more than the most." }
						: { min: "Smallest drop", max: "Largest drop", order: "The smallest cannot be more than the largest." },
					messages
						? { min: TREASURE_LIMITS.minMessages, max: TREASURE_LIMITS.maxMessages }
						: { min: TREASURE_LIMITS.minAmount, max: TREASURE_LIMITS.maxAmount },
				);

				if (!range.ok) problems.push(...range.problems);
				else if (messages) Object.assign(next, { minMessages: range.min, maxMessages: range.max });
				else Object.assign(next, { minAmount: range.min, maxAmount: range.max });
			} else if (context.action === "save-cooldown") {
				const minutes = parseWholeNumber(fields.getTextInputValue("minutes"), "Minutes", {
					min: TREASURE_LIMITS.minCooldownMinutes,
					max: TREASURE_LIMITS.maxCooldownMinutes,
				});

				if (!minutes.ok) problems.push(minutes.reason);
				else next.cooldownMs = minutes.value * MINUTE_MS;
			} else {
				return;
			}

			if (problems.length > 0) {
				await interaction.reply({ embeds: [errorEmbed(problems.join("\n"))], flags: MessageFlags.Ephemeral });
				return;
			}

			await saveTreasureConfig(guildId, { ...toStored(next), lastModifiedBy: interaction.user.id });

			// A modal opened elsewhere cannot edit this message, so it answers privately.
			if (interaction.isFromMessage()) await interaction.update(await render(guildId));
			else await interaction.reply({ ...(await render(guildId)), flags: MessageFlags.Ephemeral });
		},
	}),
);
