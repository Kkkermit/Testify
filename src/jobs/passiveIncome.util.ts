import { type TestifyClient } from "@core/client";
import { creditBank, incomeEarners } from "@database/repositories/economyRepository";
import { hourlyIncome } from "@lib/economy";

/** Pays each account's hour into its bank, a fraction of a coin as a whole one that often, so small savings earn too. */
export async function payPassiveIncome(client: TestifyClient, roll: () => number = Math.random): Promise<void> {
	let paid = 0;
	let total = 0;

	for await (const account of incomeEarners()) {
		const income = Math.floor(hourlyIncome(account) + roll());
		if (income <= 0) continue;

		await creditBank(account.guildId, account.userId, income);
		paid += 1;
		total += income;
	}

	if (paid > 0) client.logger.debug({ accounts: paid, total }, "[INCOME] Paid passive income.");
}
