import { type ColorResolvable, type User } from "discord.js";
import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import { strings } from "@config/strings";
import { theme } from "@config/theme";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import {
	claimCooldown,
	debitWallet,
	findAccount,
	getOrCreateAccount,
	incrementCounters,
	removeInventoryItem,
	transfer,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import { planRobbery, readyAt } from "@lib/economy";
import { discordTime, escapeMarkdown, formatNumber } from "@lib/format";

interface RobberyOutcome {
	title: string;
	line: string;
	result: string;
	colour: ColorResolvable;
	wallet: number | null;
}

function robberyEmbed(robber: User, target: User, outcome: RobberyOutcome, nextTry: number) {
	return embed({
		colour: outcome.colour,
		author: { name: robber.username, iconURL: robber.displayAvatarURL() },
		title: outcome.title,
		description: outcome.line,
		thumbnail: target.displayAvatarURL(),
		fields: [
			{ name: "Target", value: `<@${target.id}> · **@${escapeMarkdown(target.username)}**`, inline: true },
			{ name: "Result", value: outcome.result, inline: true },
			...(outcome.wallet === null ? [] : [{ name: "Your wallet", value: formatNumber(outcome.wallet), inline: true }]),
			{ name: "Next try", value: discordTime(nextTry, "R"), inline: true },
		],
	});
}

export default defineCommand({
	name: "rob",
	description: "Tries to rob another member's wallet.",
	category: "economy",
	guildOnly: true,
	options: [{ name: "user", description: "Who to rob.", type: "user", required: true }],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user", true);

		if (!(await getTuning(guild.id)).robbing) {
			throw new UserFacingError("Robbing is switched off in this server.");
		}
		if (target.id === interaction.user.id) throw new UserFacingError(strings.economy.selfTarget);
		if (target.bot) throw new UserFacingError(strings.economy.botTarget);

		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const now = Date.now();

		const ready = readyAt(account, "rob");
		if (now < ready) throw new UserFacingError(`Lay low for now. You can rob again ${discordTime(ready, "R")}.`);

		const victim = await findAccount(guild.id, target.id);
		if (!victim) throw new UserFacingError(strings.economy.targetNoAccount(escapeMarkdown(target.username)));
		if (victim.wallet < ECONOMY.robMinTargetWallet) {
			throw new UserFacingError(`${escapeMarkdown(target.username)} does not have enough on them to be worth robbing.`);
		}

		if (!(await claimCooldown(guild.id, interaction.user.id, "rob", account.lastRobbed, new Date(now)))) {
			throw new UserFacingError("You are already in the middle of a robbery.");
		}
		const nextTry = now + ECONOMY_COOLDOWNS.rob;
		const name = `**${escapeMarkdown(target.displayName)}**`;
		const send = async (outcome: RobberyOutcome): Promise<void> => {
			await reply(interaction, {
				embeds: [robberyEmbed(interaction.user, target, outcome, nextTry)],
				allowedMentions: { parse: [] },
			});
		};

		const padlocked = await removeInventoryItem(guild.id, target.id, "padlock", 1);
		if (padlocked) {
			await incrementCounters(guild.id, interaction.user.id, { robberyFailed: 1 });
			await send({
				title: `🔒 ${escapeMarkdown(target.displayName)}'s padlock held`,
				line: `You went for ${name}'s wallet, but their padlock held. It broke in the process, so next time it will not.`,
				result: "Nothing taken, nothing lost",
				colour: theme.colours.warning,
				wallet: null,
			});
			return;
		}

		const plan = planRobbery({ robber: account.wallet, target: victim.wallet });
		const line = (amount: number): string =>
			plan.line.replaceAll("{amount}", formatNumber(amount)).replaceAll("{target}", () => name);

		if (plan.rule.success) {
			if (!(await transfer(guild.id, target.id, interaction.user.id, plan.amount))) {
				throw new UserFacingError(`${escapeMarkdown(target.username)} emptied their wallet before you got there.`);
			}
			await incrementCounters(guild.id, interaction.user.id, { robberySuccess: 1 });
			const after = await findAccount(guild.id, interaction.user.id);
			await send({
				title: `💰 You robbed ${escapeMarkdown(target.displayName)}`,
				line: line(plan.amount),
				result: `+${formatNumber(plan.amount)}`,
				colour: theme.colours.success,
				wallet: after?.wallet ?? null,
			});
			return;
		}

		// A fine is taken only if the wallet still holds it; one spent since the robbery began costs nothing.
		const fine = async (): Promise<boolean> =>
			plan.rule.toTarget === true
				? transfer(guild.id, interaction.user.id, target.id, plan.amount)
				: (await debitWallet(guild.id, interaction.user.id, plan.amount)) !== null;
		const lost = plan.amount > 0 && (await fine()) ? plan.amount : 0;
		await incrementCounters(guild.id, interaction.user.id, { robberyFailed: 1 });
		const after = lost > 0 ? await findAccount(guild.id, interaction.user.id) : null;

		await send({
			title: `🚨 Your robbery of ${escapeMarkdown(target.displayName)} failed`,
			line:
				lost > 0 || plan.amount === 0
					? line(lost)
					: `${line(0)}\n-# Your wallet was already empty, so it cost you nothing.`,
			result:
				lost > 0
					? `−${formatNumber(lost)}${plan.rule.toTarget === true ? ` to ${escapeMarkdown(target.displayName)}` : ""}`
					: "Nothing lost",
			colour: lost > 0 ? theme.colours.error : theme.colours.warning,
			wallet: after?.wallet ?? null,
		});
	},
});
