import { ButtonStyle, PermissionFlagsBits } from "discord.js";
import { strings } from "@config/strings";
import { customId } from "@core/button";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { deleteAccount } from "@database/repositories/economyRepository";
import { button, personText, reply, row, successEmbed, warningEmbed } from "@lib/discord";
import { escapeMarkdown } from "@lib/format";

/** The dangerous button says what it does and is the red one, unlike the shared confirm row's green Confirm. */
const confirmation = (what: "economy" | "levels", label: string, ownerId: string) =>
	row(
		button({ id: customId("reset", `${what}-yes`, ownerId), label, style: ButtonStyle.Danger }),
		button({ id: customId("reset", `${what}-no`, ownerId), label: "Cancel" }),
	);

export default defineCommand({
	name: "reset",
	description: "Resets economy or level data.",
	category: "economy",
	private: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.Administrator],
	subcommands: [
		{
			name: "user",
			description: "Wipe one member's economy account.",
			options: [{ name: "user", description: "Whose account to wipe.", type: "user", required: true }],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user", true);

				const deleted = await deleteAccount(guild.id, target.id);
				if (!deleted) throw new UserFacingError(strings.economy.targetNoAccount(escapeMarkdown(target.username)));

				await reply(interaction, { embeds: [successEmbed(`Wiped the economy account of ${personText(target)}.`)] });
			},
		},
		{
			name: "server",
			description: "Wipe every economy account in this server.",
			async run(interaction) {
				await reply(interaction, {
					embeds: [
						warningEmbed("This will delete **every** economy account in this server. There is no undo. Confirm below."),
					],
					components: [confirmation("economy", "Delete everything", interaction.user.id)],
				});
			},
		},
		{
			name: "levels",
			description: "Wipe every level in this server.",
			async run(interaction) {
				await reply(interaction, {
					embeds: [warningEmbed("This will reset **every** member's level in this server. Confirm below.")],
					components: [confirmation("levels", "Reset all levels", interaction.user.id)],
				});
			},
		},
	],
});
