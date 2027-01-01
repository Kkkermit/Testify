import { type InteractionEditReplyOptions } from "discord.js";
import { strings } from "@config/strings";
import { type TestifyClient } from "@core/client";
import { UserFacingError, toError } from "@core/errors";
import { recordCasinoPlays } from "@database/repositories/casinoStatsRepository";
import { adjustWallet, debitWallet, requireAccount } from "@database/repositories/economyRepository";
import { CASINO_TIMING } from "@lib/casino/casino.constants";
import { instantSettledMessage, instantSpinningMessage } from "@lib/casino/casinoPanel.util";
import { betLimitRefusal, readCasinoSettings } from "@lib/casino/casinoSettings.util";
import { type InstantOutcome } from "@lib/casino/instantGames.util";
import { resolveAmount } from "@lib/format/amount.util";

/** Money in and out of the casino: a bet is refused or taken before its game is shown, and winnings go straight back. */

export interface Player {
	guildId: string;
	userId: string;
}

/** Whatever can answer an interaction: a slash command, a prefix command or a button. */
export interface Responder {
	deferred: boolean;
	replied: boolean;
	deferReply(): Promise<unknown>;
	editReply(options: InteractionEditReplyOptions): Promise<unknown>;
}

/** `all`, `half` or a number as one bet, held to the table's limits, and the wallet it was read against. */
async function readBet(player: Player, amount: string): Promise<{ bet: number; held: number }> {
	const { wallet } = await requireAccount(player.guildId, player.userId);
	const bet = resolveAmount(amount, wallet);

	const refusal = betLimitRefusal(await readCasinoSettings(player.guildId), bet);
	if (refusal !== null) throw new UserFacingError(refusal);

	return { bet, held: wallet };
}

/** Conditional, so it cannot overdraw; a game already decided gives back what it `returned` in the same update. */
async function debitBet(player: Player, bet: number, held: number, returned = 0): Promise<number> {
	const debited = await debitWallet(player.guildId, player.userId, bet, { gambled: 1, wallet: returned });
	if (debited === null) throw new UserFacingError(strings.economy.insufficientWallet(bet - held));

	return debited.wallet;
}

/** Takes a bet and answers with the wallet after; `count` chips put down together are each held to the limits. */
export async function takeStake(player: Player, amount: string, count = 1): Promise<{ bet: number; wallet: number }> {
	const { bet: each, held } = await readBet(player, amount);
	const bet = each * count;

	return { bet, wallet: await debitBet(player, bet, held) };
}

/** Takes a further sum for a hand already on the table, or null when the wallet cannot cover it. */
export async function takeMore(player: Player, amount: number): Promise<number | null> {
	const debited = await debitWallet(player.guildId, player.userId, amount);

	return debited?.wallet ?? null;
}

/** Hands winnings back and answers with the wallet after, or null when there was nothing to pay. */
export async function payOut(player: Player, amount: number): Promise<number | null> {
	if (amount <= 0) return null;

	return (await adjustWallet(player.guildId, player.userId, amount)).wallet;
}

let reveals = 0;

/** Players whose last game is still being drawn: a render takes a moment, and a player gets one at a time per server. */
const drawing = new Set<string>();

/** Settles the whole game in one update, then plays the animation and swaps it for the settled picture once it has run. */
export async function playInstant(
	responder: Responder,
	client: TestifyClient,
	player: Player,
	amount: string,
	settle: (stake: number) => InstantOutcome,
): Promise<void> {
	const key = `${player.guildId}:${player.userId}`;
	if (drawing.has(key)) throw new UserFacingError("Your last game is still being dealt. Give it a second.");

	const deal = async (): Promise<{ outcome: InstantOutcome; bet: number; wallet: number; durationMs: number }> => {
		const { bet, held } = await readBet(player, amount);
		const outcome = settle(bet);
		const wallet = await debitBet(player, bet, held, outcome.returned);
		await recordCasinoPlays([{ ...player, game: outcome.game, staked: bet, returned: outcome.returned }]);

		// Paid before the reply is deferred, so an interaction that has already expired costs the picture, not the winnings.
		if (!responder.deferred && !responder.replied) await responder.deferReply();
		const spin = await outcome.animate();
		await responder.editReply(instantSpinningMessage(outcome, bet, spin.gif));

		return { outcome, bet, wallet, durationMs: spin.durationMs };
	};

	drawing.add(key);
	const dealt = await deal().finally(() => drawing.delete(key));
	const { outcome, bet, wallet } = dealt;

	reveals += 1;
	client.timers.after(`casino-reveal-${reveals}`, dealt.durationMs + CASINO_TIMING.revealMarginMs, async () => {
		try {
			await responder.editReply(instantSettledMessage(outcome, bet, wallet, player.userId, outcome.still()));
		} catch (error) {
			// A message deleted mid-spin is not a failure; the money was settled before it was shown.
			client.logger.debug(
				{ err: toError(error), guildId: player.guildId },
				"[CASINO] Could not show how a game ended. Its money was settled first.",
			);
		}
	});
}
