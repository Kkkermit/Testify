import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { countBirthdays } from "@database/repositories/birthdayRepository";
import { applyBirthdaySettings, BIRTHDAY_PANEL_ID, birthdaySettingsPanel, readBirthdaySettings } from "@lib/birthdays";
import { modalForm, pickedChannelId, redrawPanel, requireManageServer } from "@lib/discord";
import { recordsSettings } from "@lib/settings";
import { BIRTHDAY_LIMITS, sanitiseText } from "@testify/shared";

export default recordsSettings(
	["birthdays.update"],
	defineButton({
		id: BIRTHDAY_PANEL_ID,
		ownerOnly: true,

		async run(interaction, context) {
			const guild = interaction.guild;
			if (guild === null) return;

			requireManageServer(interaction, "change birthday posts");

			const ownerId = interaction.user.id;
			const current = await readBirthdaySettings(guild);

			if (interaction.isButton() && context.action === "edit") {
				await interaction.showModal(
					modalForm({
						id: BIRTHDAY_PANEL_ID,
						action: "save-message",
						args: [ownerId],
						title: "Birthday message",
						fields: [
							{
								id: "message",
								label: "The message",
								value: current.message,
								paragraph: true,
								maxLength: BIRTHDAY_LIMITS.maxMessage,
							},
						],
					}),
				);
				return;
			}

			let settings;
			let note: string;

			if (interaction.isModalSubmit() && context.action === "save-message") {
				const message = sanitiseText(interaction.fields.getTextInputValue("message"));
				if (message === "") throw new UserFacingError("Write something for the birthday post to say.");
				settings = await applyBirthdaySettings(guild, { message }, ownerId);
				note = "The birthday message is saved.";
			} else if (interaction.isChannelSelectMenu() && context.action === "channel") {
				const channelId = await pickedChannelId(interaction, guild);
				if (channelId === null) return;
				settings = await applyBirthdaySettings(guild, { channelId }, ownerId);
				note = `Birthdays will be posted in <#${channelId}>.`;
			} else if (interaction.isButton() && context.action === "toggle") {
				settings = await applyBirthdaySettings(guild, { enabled: !current.enabled }, ownerId);
				note = settings.enabled ? "Birthday posts are on." : "Birthday posts are off.";
			} else {
				return;
			}

			const shared = await countBirthdays(guild.id);
			await redrawPanel(interaction, birthdaySettingsPanel(settings, shared, ownerId, note));
		},
	}),
);
