import { randomInt } from "node:crypto";
import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import {
	adjustWallet,
	claimCooldown,
	getOrCreateAccount,
	incrementCounters,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import { findJobByName, jobLevel, levelBonus, readyAt } from "@lib/economy";
import { discordTime, formatDuration, formatNumber } from "@lib/format";
import { atRate } from "@testify/shared";

const SCENARIOS = [
	"You covered a shift and nobody noticed you were on your phone.",
	"You fixed the coffee machine and everyone treated you like a hero.",
	"You finished a rush job ahead of schedule.",
	"You cleared the backlog and got a small bonus.",
	"You worked a double and regret nothing.",
];

export default defineCommand({
	name: "work",
	description: "Works a shift for money.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const now = Date.now();

		const ready = readyAt(account, "work");
		if (now < ready) {
			throw new UserFacingError(`You are still tired. Try again in **${formatDuration(ready - now)}**.`);
		}

		if (!(await claimCooldown(guild.id, interaction.user.id, "work", account.lastWorked, new Date(now)))) {
			throw new UserFacingError("You have only just started a shift.");
		}

		const job = findJobByName(account.job);
		const base = job?.basePay ?? randomInt(ECONOMY.workMinPay, ECONOMY.workMaxPay + 1);
		const level = jobLevel(account);
		const bonus = levelBonus(base, level);
		const pay = atRate(base + bonus, (await getTuning(guild.id)).payRate);

		await adjustWallet(guild.id, interaction.user.id, pay);
		await incrementCounters(guild.id, interaction.user.id, {
			worked: 1,
			hoursWorked: 1,
			...(job === undefined ? {} : { jobShifts: 1 }),
		});

		const jobShifts = (account.jobShifts ?? 0) + 1;
		const reached = jobLevel({ job: account.job, jobShifts });
		const promoted = reached > level ? `\n\n⬆️ You are now a **level ${String(reached)}** ${account.job}.` : "";
		const left = ECONOMY.shiftsPerLevel - (jobShifts % ECONOMY.shiftsPerLevel);
		const next = `${String(left)} more ${left === 1 ? "shift" : "shifts"} to level ${String(reached + 1)}`;

		await reply(interaction, {
			embeds: [
				embed({
					category: "economy",
					title: `${job?.emoji ?? "\u{1f4bc}"} ${job?.name ?? "Odd jobs"}`,
					description: `${SCENARIOS[randomInt(SCENARIOS.length)]}\n\nYou earned **${formatNumber(pay)}**.${promoted}`,
					fields: [
						{ name: "Base pay", value: formatNumber(base), inline: true },
						...(job === undefined
							? []
							: [{ name: `Level ${String(level)} bonus`, value: formatNumber(bonus), inline: true }]),
						{ name: "Next shift", value: discordTime(now + ECONOMY_COOLDOWNS.work, "R"), inline: true },
					],
					...(reached > 0 && reached < ECONOMY.jobMaxLevel ? { footer: next } : {}),
				}),
			],
		});
	},
});
