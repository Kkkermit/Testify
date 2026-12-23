import { randomInt } from "node:crypto";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { requireAccount } from "@database/repositories/economyRepository";
import {
	balancePanel,
	balancesOf,
	dailyReady,
	INVENTORY_PANEL_ID,
	inventoryScreen,
	shopScreen,
	useItem,
} from "@lib/economy";

export default defineButton({
	id: INVENTORY_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null) return;
		if (!interaction.isButton()) return;

		const guildId = interaction.guild.id;
		const userId = interaction.user.id;
		const username = interaction.user.username;

		switch (context.action) {
			case "use": {
				const [itemId = "", rawPage = "0"] = context.args;
				const result = await useItem(guildId, userId, itemId, (min, max) => randomInt(min, max + 1));
				if (!result.used) throw new UserFacingError(result.message);
				const updated = await requireAccount(guildId, userId);

				await interaction.update(
					inventoryScreen(updated, username, userId, Number.parseInt(rawPage, 10) || 0, result.message),
				);
				return;
			}

			case "page": {
				const [rawPage = "0"] = context.args;
				const account = await requireAccount(guildId, userId);

				await interaction.update(inventoryScreen(account, username, userId, Number.parseInt(rawPage, 10) || 0));
				return;
			}

			case "shop": {
				const account = await requireAccount(guildId, userId);
				await interaction.update(shopScreen({ section: "items" }, balancesOf(account), userId));
				return;
			}

			case "bal": {
				const account = await requireAccount(guildId, userId);
				await interaction.update(
					balancePanel(
						{
							wallet: account.wallet,
							bank: account.bank,
							username,
							avatarUrl: interaction.user.displayAvatarURL(),
							own: true,
							dailyReady: dailyReady(account.lastDaily),
						},
						userId,
					),
				);
				return;
			}

			default:
				return;
		}
	},
});
