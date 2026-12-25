import { type TestifyClient } from "@core/client";
import { databaseDown } from "@core/databaseDown";
import { toError } from "@core/errors";
import { creditBank, incomeEarners } from "@database/repositories/economyRepository";
import { countDone } from "@lib/bot";
import { hourlyIncome } from "@lib/economy";

/** Pays each account's hour into its bank, a fraction of a coin as a whole one that often, so small savings earn too. */
export async function payPassiveIncome(client: TestifyClient, roll: () => number = Math.random): Promise<void> {
	let paid = 0;
	let total = 0;
	const failed: unknown[] = [];

	for await (const account of incomeEarners()) {
		try {
			const income = Math.floor(hourlyIncome(account) + roll());
			if (income <= 0) continue;

			await creditBank(account.guildId, account.userId, income);
			paid += 1;
			total += income;
		} catch (error) {
			// One account that cannot be paid costs nobody else their hour; a database that is away costs everybody's.
			if (databaseDown(error)) throw error;
			failed.push(error);
		}
	}

	if (failed.length > 0) {
		client.logger.warn(
			{ err: toError(failed[0]), accounts: failed.length },
			"[INCOME] Could not pay some accounts their passive income this hour.",
		);
	}

	if (paid > 0) {
		countDone("income_paid", paid);
		client.logger.debug({ accounts: paid, total }, "[INCOME] Paid passive income.");
	}
}
