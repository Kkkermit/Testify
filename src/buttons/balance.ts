import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { requireAccount } from "@database/repositories/economyRepository";
import {
	amountPanel,
	BALANCE_PANEL_ID,
	balancePanel,
	balancesOf,
	claimDaily,
	inventoryScreen,
	shopScreen,
} from "@lib/economy";

export default defineButton({
	id: BALANCE_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null) return;
		if (!interaction.isButton()) return;

		const guildId = interaction.guild.id;
		const userId = interaction.user.id;
		const account = await requireAccount(guildId, userId);

		switch (context.action) {
			case "daily": {
				const result = await claimDaily(guildId, userId);
				if (!result.claimed) throw new UserFacingError(result.message);
				const updated = await requireAccount(guildId, userId);

				await interaction.update(balancePanel(updated, interaction.user, userId, result.message));
				return;
			}

			case "shop":
				await interaction.update(shopScreen({ section: "items", from: "balance" }, balancesOf(account), userId));
				return;

			case "inv":
				await interaction.update(inventoryScreen(account, interaction.user.username, userId));
				return;

			case "refresh":
				await interaction.update(balancePanel(account, interaction.user, userId));
				return;

			case "dep":
			case "wit":
				await interaction.update(amountPanel(context.action, account, userId, "balance"));
				return;

			default:
				return;
		}
	},
});
