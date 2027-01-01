import { randomInt } from "node:crypto";
import { type EmbedBuilder, PermissionFlagsBits } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { type LotteryRecord, type LotteryWinner } from "@database/models/lottery.schema";
import { creditEach } from "@database/repositories/economyRepository";
import { claimDueDraw, recordDraw } from "@database/repositories/lotteryRepository";
import { canPostNow, embed } from "@lib/discord";
import { formatNumber } from "@lib/format";

const DRAWS_PER_RUN = 10;

/** Each person's tickets, summed in case one person holds two entries. */
function ticketsHeld(lottery: LotteryRecord): Map<string, { userTag: string; tickets: number }> {
	const held = new Map<string, { userTag: string; tickets: number }>();
	for (const entry of lottery.entries) {
		if (!(entry.tickets > 0)) continue;
		held.set(entry.userId, { userTag: entry.userTag, tickets: (held.get(entry.userId)?.tickets ?? 0) + entry.tickets });
	}
	return held;
}

/** Different people picked by ticket, so more tickets is a better chance but never a second prize. */
function pickWinners(lottery: LotteryRecord, held: Map<string, { userTag: string; tickets: number }>): LotteryWinner[] {
	const count = Math.min(lottery.maxWinners, held.size);
	if (count === 0) return [];
	// Divided between the people who actually win, so a pot with fewer entrants than prizes is still paid out whole.
	const share = Math.floor(lottery.prizePool / count);
	const left = new Map(held);
	let ticketsLeft = [...left.values()].reduce((total, entry) => total + entry.tickets, 0);
	const winners: LotteryWinner[] = [];

	while (winners.length < count) {
		let roll = randomInt(ticketsLeft);
		for (const [userId, entry] of left) {
			if (roll >= entry.tickets) {
				roll -= entry.tickets;
				continue;
			}
			left.delete(userId);
			ticketsLeft -= entry.tickets;
			winners.push({ userId, userTag: entry.userTag, prizeAmount: share });
			break;
		}
	}

	return winners;
}

function drawEmbed(lottery: LotteryRecord, winners: readonly LotteryWinner[], tickets: number): EmbedBuilder {
	const nextDraw = { name: "Next draw", value: `<t:${String(Math.floor(lottery.nextDrawTime.getTime() / 1_000))}:R>` };

	if (winners.length === 0) {
		return embed({
			category: "economy",
			title: "🎟️ Lottery draw",
			description: "Nobody entered this round, so the prize pool rolls over.",
			fields: [{ ...nextDraw, inline: true }],
		});
	}

	const shared = winners.length === 1 ? "went to one winner" : `was shared between ${String(winners.length)} winners`;
	return embed({
		category: "economy",
		title: "🎟️ Lottery draw",
		description: `**${formatNumber(lottery.prizePool)}** ${shared}.`,
		fields: [
			{
				name: "Winners",
				value: winners.map((winner) => `<@${winner.userId}> — **${formatNumber(winner.prizeAmount)}**`).join("\n"),
			},
			{ name: "Tickets sold", value: formatNumber(tickets), inline: true },
			{ ...nextDraw, inline: true },
		],
	});
}

export async function runLotteryDraws(client: TestifyClient): Promise<void> {
	for (let processed = 0; processed < DRAWS_PER_RUN; processed += 1) {
		const lottery = await claimDueDraw();
		if (!lottery) return;

		const held = ticketsHeld(lottery);
		const tickets = [...held.values()].reduce((total, entry) => total + entry.tickets, 0);
		const winners = pickWinners(lottery, held);

		// The pot and the drawn tickets go first, so a payout that fails part-way cannot leave them to be paid again.
		await recordDraw(lottery, {
			drawTime: new Date(),
			totalPrizePool: lottery.prizePool,
			totalTickets: tickets,
			winners,
		});
		await creditEach(
			lottery.guildId,
			winners.map(({ userId, prizeAmount }) => ({ userId, gains: { wallet: prizeAmount } })),
		);

		const where = { guildId: lottery.guildId, channelId: lottery.announcementChannelId };
		client.logger.info(
			{ ...where, tickets, winners: winners.length, prizePool: lottery.prizePool },
			"[LOTTERY] Drew a lottery.",
		);

		// The prizes are paid by now, so a channel that refuses the post must not hold back the other servers' draws.
		try {
			const channel = await client.channels.fetch(lottery.announcementChannelId);
			if (channel?.isSendable() !== true || !canPostNow(channel, [PermissionFlagsBits.EmbedLinks])) {
				client.logger.info(
					where,
					"[LOTTERY] A draw could not be announced, because the bot may not post in its channel. The prizes were paid.",
				);
				continue;
			}
			await channel.send({ embeds: [drawEmbed(lottery, winners, tickets)] });
		} catch (error) {
			client.logger.warn(
				{ ...where, err: toError(error) },
				"[LOTTERY] A draw could not be announced in its channel. The prizes were paid.",
			);
		}
	}
}
