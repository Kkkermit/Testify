import { randomInt } from "node:crypto";
import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { claimCooldown, getOrCreateAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import { readyAt } from "@lib/economy";
import { discordTime, formatNumber } from "@lib/format";
import { atRate } from "@testify/shared";

export default defineCommand({
	name: "beg",
	description: "Asks strangers for spare change.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const now = Date.now();

		const ready = readyAt(account, "beg");
		if (now < ready) throw new UserFacingError(`Give it a rest. Try again ${discordTime(ready, "R")}.`);

		const amount = atRate(randomInt(ECONOMY.begMin, ECONOMY.begMax + 1), (await getTuning(guild.id)).payRate);
		const gains = { wallet: amount, begged: 1 };
		if (!(await claimCooldown(guild.id, interaction.user.id, "beg", account.lastBegged, new Date(now), gains))) {
			throw new UserFacingError("You only just asked. Give it a few minutes.");
		}

		await reply(interaction, {
			embeds: [
				embed({
					category: "economy",
					title: "🙏 Begging",
					description:
						amount > 0
							? `Someone took pity on you and handed over **${formatNumber(amount)}**.`
							: "Nobody gave you anything. Better luck next time.",
					fields: [{ name: "Next try", value: discordTime(now + ECONOMY_COOLDOWNS.beg, "R"), inline: true }],
				}),
			],
		});
	},
});
