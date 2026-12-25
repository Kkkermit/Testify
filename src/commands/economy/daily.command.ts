import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { requireAccount } from "@database/repositories/economyRepository";
import { reply } from "@lib/discord";
import { balancePanel, claimDaily } from "@lib/economy";

export default defineCommand({
	name: "daily",
	description: "Claims your daily reward.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const result = await claimDaily(guild.id, interaction.user.id);
		if (!result.claimed) throw new UserFacingError(result.message);

		const account = await requireAccount(guild.id, interaction.user.id);
		await reply(interaction, balancePanel(account, interaction.user, interaction.user.id, result.message));
	},
});
