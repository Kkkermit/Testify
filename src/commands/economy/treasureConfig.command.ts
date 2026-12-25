import { PermissionFlagsBits } from "discord.js";
import { type CommandInput, defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { reply, successEmbed } from "@lib/discord";
import { applyTreasure, readTreasure, treasurePanel } from "@lib/economy";
import { recordsSettings } from "@lib/settings";

/** The numbers and the buttons that change them, under `status` too, since a slash command has no bare form. */
async function showPanel(interaction: CommandInput): Promise<void> {
	await reply(interaction, treasurePanel(await readTreasure(inGuild(interaction).id), interaction.user.id));
}

export default recordsSettings(
	["treasure.update"],
	defineCommand({
		name: "treasure",
		description: "Configures random money drops in chat.",
		category: "economy",
		private: true,
		guildOnly: true,
		permissions: [PermissionFlagsBits.ManageGuild],
		subcommands: [
			{
				name: "configure",
				description: "Set how treasure drops behave.",
				options: [
					{ name: "enabled", description: "Whether drops happen at all.", type: "boolean", required: true },
					{
						name: "min-messages",
						description: "Fewest messages between drops.",
						type: "integer",
						min: 5,
						max: 500,
					},
					{
						name: "max-messages",
						description: "Most messages between drops.",
						type: "integer",
						min: 5,
						max: 1000,
					},
					{ name: "min-amount", description: "Smallest drop.", type: "integer", min: 1, max: 100000 },
					{ name: "max-amount", description: "Largest drop.", type: "integer", min: 1, max: 100000 },
				],
				async run(interaction) {
					const guild = inGuild(interaction);
					const given = (name: string): number | undefined => interaction.options.getInteger(name) ?? undefined;

					const result = await applyTreasure(
						guild.id,
						{
							enabled: interaction.options.getBoolean("enabled", true),
							minMessages: given("min-messages"),
							maxMessages: given("max-messages"),
							minAmount: given("min-amount"),
							maxAmount: given("max-amount"),
						},
						interaction.user.id,
					);
					if ("problem" in result) throw new UserFacingError(result.problem);

					await reply(interaction, { embeds: [successEmbed("Treasure drop settings saved.")] });
				},
			},
			{
				name: "status",
				description: "Show the current treasure settings.",
				run: showPanel,
			},
		],

		run: showPanel,
	}),
);
