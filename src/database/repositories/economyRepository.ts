import { type PipelineStage, type QueryFilter, type UpdateQuery } from "mongoose";
import { ECONOMY, ECONOMY_COOLDOWN_FIELDS, type EconomyCooldownKey } from "@config/constants";
import { strings } from "@config/strings";
import { UserFacingError } from "@core/errors";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { Economy, type EconomyAccount, type InventoryItem, type Pet } from "@database/models/economy.schema";
import { getTuning } from "@database/repositories/tuningRepository";
import { escapeMarkdown } from "@lib/format/format.util";

/** Amounts added to an account in the same update as whatever they belong to, so neither can happen alone. */
type Gains = Partial<Record<keyof EconomyAccount, number>>;

const LEAN = { lean: true as const, returnDocument: "after" as const };

export async function getOrCreateAccount(guildId: string, userId: string): Promise<EconomyAccount> {
	return Economy.findOneAndUpdate(
		{ guildId, userId },
		{
			$setOnInsert: { guildId, userId, wallet: (await getTuning(guildId)).startingWallet, bank: ECONOMY.startingBank },
		},
		{ ...LEAN, upsert: true, setDefaultsOnInsert: true },
	).exec() as Promise<EconomyAccount>;
}

export async function findAccount(guildId: string, userId: string): Promise<EconomyAccount | null> {
	return Economy.findOne({ guildId, userId }).lean<EconomyAccount>().exec();
}

/** Throws a user-facing error when the account does not exist yet. */
export async function requireAccount(guildId: string, userId: string): Promise<EconomyAccount> {
	const account = await findAccount(guildId, userId);
	if (!account) throw new UserFacingError(strings.economy.noAccount);
	return account;
}

export async function requireAccountOf(
	guildId: string,
	target: { id: string; username: string },
	askerId: string,
): Promise<EconomyAccount> {
	const account = await findAccount(guildId, target.id);
	if (account) return account;
	throw new UserFacingError(
		target.id === askerId
			? strings.economy.noAccount
			: strings.economy.targetNoAccount(escapeMarkdown(target.username)),
	);
}

async function accountExists(guildId: string, userId: string): Promise<boolean> {
	return (await Economy.exists({ guildId, userId })) !== null;
}

export async function createAccount(guildId: string, userId: string): Promise<EconomyAccount | null> {
	if (await accountExists(guildId, userId)) return null;
	return getOrCreateAccount(guildId, userId);
}

export async function deleteAccount(guildId: string, userId: string): Promise<boolean> {
	const result = await Economy.deleteOne({ guildId, userId }).exec();
	return result.deletedCount > 0;
}

const ADJUST_ATTEMPTS = 3;

/** Made first when missing, and made again when it was deleted between the two writes, so a payout is never lost. */
async function adjustBalance(
	field: "wallet" | "bank",
	guildId: string,
	userId: string,
	delta: number,
): Promise<EconomyAccount> {
	for (let attempt = 0; attempt < ADJUST_ATTEMPTS; attempt += 1) {
		await getOrCreateAccount(guildId, userId);
		const account = (await Economy.findOneAndUpdate(
			{ guildId, userId },
			{ $inc: { [field]: delta } },
			LEAN,
		).exec()) as EconomyAccount | null;
		if (account !== null) return account;
	}

	throw new Error(`The ${field} of ${userId} in ${guildId} could not be changed: the account kept being deleted.`);
}

export async function adjustWallet(guildId: string, userId: string, delta: number): Promise<EconomyAccount> {
	return adjustBalance("wallet", guildId, userId, delta);
}

export async function adjustBank(guildId: string, userId: string, delta: number): Promise<EconomyAccount> {
	return adjustBalance("bank", guildId, userId, delta);
}

/** A negative debit would be a credit, so one is a bug however it arrived, and nothing moves. */
function refuseNegative(amount: number): void {
	if (!Number.isFinite(amount) || amount < 0)
		throw new Error(`Refused to debit ${String(amount)}: a debit is never negative.`);
}

/** The filter requires sufficient funds, so two concurrent spends cannot both succeed. */
async function debit(
	field: "wallet" | "bank",
	guildId: string,
	userId: string,
	amount: number,
	gains: Gains,
): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	return Economy.findOneAndUpdate(
		{ guildId, userId, [field]: { $gte: amount } },
		{ $inc: { ...gains, [field]: (gains[field] ?? 0) - amount } },
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();
}

export async function debitWallet(
	guildId: string,
	userId: string,
	amount: number,
	gains: Gains = {},
): Promise<EconomyAccount | null> {
	return debit("wallet", guildId, userId, amount, gains);
}

export async function debitBank(
	guildId: string,
	userId: string,
	amount: number,
	gains: Gains = {},
): Promise<EconomyAccount | null> {
	return debit("bank", guildId, userId, amount, gains);
}

export async function deposit(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	return debitWallet(guildId, userId, amount, { bank: amount });
}

export async function withdraw(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	return debitBank(guildId, userId, amount, { wallet: amount });
}

/**
 * Both halves in one message to the database, so losing it cannot take the money without giving it. A sender without
 * enough makes the first half an insert, which the receiver's id refuses, and an ordered batch stops where it fails.
 */
export async function transfer(guildId: string, fromId: string, toId: string, amount: number): Promise<boolean> {
	refuseNegative(amount);
	// Asked first, so a transfer that was never going to happen does not open an account for whoever it named.
	if ((await Economy.exists({ guildId, userId: fromId, wallet: { $gte: amount } })) === null) return false;
	const { _id } = (await getOrCreateAccount(guildId, toId)) as EconomyAccount & { _id: unknown };

	try {
		await Economy.bulkWrite([
			{
				updateOne: {
					filter: { guildId, userId: fromId, wallet: { $gte: amount } },
					update: { $inc: { wallet: -amount }, $setOnInsert: { _id } },
					upsert: true,
				},
			},
			{ updateOne: { filter: { guildId, userId: toId }, update: { $inc: { wallet: amount } }, upsert: true } },
		]);
		return true;
	} catch (error) {
		if (isDuplicateKey(error)) return false;
		throw error;
	}
}

/** Pays everybody in one message, so a crew or a table is never left half paid. */
export async function creditEach(
	guildId: string,
	credits: readonly { userId: string; gains: Gains }[],
	fields: Partial<EconomyAccount> = {},
): Promise<void> {
	if (credits.length === 0) return;
	await Economy.bulkWrite(
		credits.map(({ userId, gains }) => ({
			updateOne: { filter: { guildId, userId }, update: { $inc: gains, $set: fields }, upsert: true },
		})),
	);
}

/** Every field but the ids can be missing on a stored record, since Mongoose adds defaults only when it writes one. */
type IncomeEarner = Pick<EconomyAccount, "guildId" | "userId"> &
	Partial<Pick<EconomyAccount, "house" | "businesses" | "pet" | "bank" | "bankUpgrades">>;

/** Every account that may earn by itself, in every server, read a batch at a time for the hourly income. */
export function incomeEarners(): AsyncIterable<IncomeEarner> {
	return Economy.find({
		$or: [
			{ house: { $ne: null } },
			{ "businesses.0": { $exists: true } },
			{ "pet.petId": { $ne: null } },
			{ bankUpgrades: { $gt: 0 } },
		],
	})
		.select({ guildId: 1, userId: 1, house: 1, businesses: 1, pet: 1, bank: 1, bankUpgrades: 1 })
		.lean<IncomeEarner[]>()
		.cursor();
}

/** For an account already known to exist, so nothing is created and the tuning is not read. */
export async function creditBank(guildId: string, userId: string, amount: number): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $inc: { bank: amount } }).exec();
}

/** Moves a cooldown on only from the value it was read at, so two runs racing cannot both be paid what it `gains`. */
export async function claimCooldown(
	guildId: string,
	userId: string,
	key: EconomyCooldownKey,
	readAt: Date | null,
	at: Date,
	gains: Gains = {},
): Promise<boolean> {
	const field = ECONOMY_COOLDOWN_FIELDS[key];
	const result = await Economy.updateOne(
		{ guildId, userId, [field]: readAt },
		{ $set: { [field]: at }, $inc: gains },
	).exec();
	return result.modifiedCount === 1;
}

export async function incrementCounters(guildId: string, userId: string, counters: Gains): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $inc: counters }).exec();
}

type LeaderboardField = "wallet" | "bank" | "total";

/** `_id` last so the order is total, since equal balances are the normal case. */
export async function getLeaderboard(
	guildId: string,
	limit: number,
	field: LeaderboardField = "total",
	skip = 0,
): Promise<(EconomyAccount & { total: number })[]> {
	if (field === "total") {
		return Economy.aggregate<EconomyAccount & { total: number }>([
			{ $match: { guildId } },
			{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
			{ $sort: { total: -1, _id: 1 } },
			{ $skip: skip },
			{ $limit: limit },
		]).exec();
	}

	const accounts = await Economy.find({ guildId })
		.sort({ [field]: -1, _id: 1 })
		.skip(skip)
		.limit(limit)
		.lean<EconomyAccount[]>()
		.exec();

	return accounts.map((account) => ({ ...account, total: account.wallet + account.bank }));
}

export async function countAccounts(guildId: string): Promise<number> {
	return Economy.countDocuments({ guildId }).exec();
}

/** Where one account sits on the leaderboard, counted in the database rather than by paging through it. */
export async function getEconomyRank(
	guildId: string,
	userId: string,
	field: LeaderboardField = "total",
): Promise<number | null> {
	return (await getEconomyStanding(guildId, userId, field))?.rank ?? null;
}

/** Somebody's balances in one server and where they rank there, or null without an account. */
export async function getEconomyStanding(
	guildId: string,
	userId: string,
	field: LeaderboardField = "total",
): Promise<(MoneyStanding & { rank: number }) | null> {
	const account = await findAccount(guildId, userId);
	if (!account) return null;

	const standing = { userId, wallet: account.wallet, bank: account.bank, total: account.wallet + account.bank };
	const [result] = await Economy.aggregate<{ ahead: number }>([
		{ $match: { guildId } },
		{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
		{ $match: { [field]: { $gt: standing[field] } } },
		{ $count: "ahead" },
	]).exec();

	return { ...standing, rank: (result?.ahead ?? 0) + 1 };
}

interface MoneyStanding {
	userId: string;
	wallet: number;
	bank: number;
	total: number;
}

/** Each person's accounts in these servers folded into one row, so the bot-wide board ranks people rather than accounts. */
function combined(guildIds: readonly string[]): PipelineStage[] {
	return [
		{ $match: { guildId: { $in: [...guildIds] } } },
		{ $group: { _id: "$userId", wallet: { $sum: "$wallet" }, bank: { $sum: "$bank" } } },
		{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
	];
}

export async function getGlobalLeaderboard(
	guildIds: readonly string[],
	limit: number,
	field: LeaderboardField = "total",
	skip = 0,
): Promise<MoneyStanding[]> {
	return Economy.aggregate<MoneyStanding>([
		...combined(guildIds),
		// `_id` is the user id here, which still makes the order total between equal balances.
		{ $sort: { [field]: -1, _id: 1 } },
		{ $skip: skip },
		{ $limit: limit },
		{ $project: { _id: 0, userId: "$_id", wallet: 1, bank: 1, total: 1 } },
	]).exec();
}

export async function countGlobalAccounts(guildIds: readonly string[]): Promise<number> {
	const [result] = await Economy.aggregate<{ people: number }>([...combined(guildIds), { $count: "people" }]).exec();

	return result?.people ?? 0;
}

export async function getGlobalRank(
	guildIds: readonly string[],
	userId: string,
	field: LeaderboardField = "total",
): Promise<number | null> {
	return (await getGlobalStanding(guildIds, userId, field))?.rank ?? null;
}

/** Somebody's balances added up across `guildIds` and where that ranks, or null with no account in any of them. */
export async function getGlobalStanding(
	guildIds: readonly string[],
	userId: string,
	field: LeaderboardField = "total",
): Promise<(MoneyStanding & { rank: number }) | null> {
	const [mine] = await Economy.aggregate<{ wallet: number; bank: number; total: number }>([
		{ $match: { guildId: { $in: [...guildIds] }, userId } },
		{ $group: { _id: "$userId", wallet: { $sum: "$wallet" }, bank: { $sum: "$bank" } } },
		{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
	]).exec();
	if (mine === undefined) return null;

	const [result] = await Economy.aggregate<{ ahead: number }>([
		...combined(guildIds),
		{ $match: { [field]: { $gt: mine[field] } } },
		{ $count: "ahead" },
	]).exec();

	return { userId, wallet: mine.wallet, bank: mine.bank, total: mine.total, rank: (result?.ahead ?? 0) + 1 };
}

export async function getGuildTotals(
	guildId: string,
): Promise<{ accounts: number; wallet: number; bank: number; richest: EconomyAccount | null }> {
	const [totals] = await Economy.aggregate<{ accounts: number; wallet: number; bank: number }>([
		{ $match: { guildId } },
		{ $group: { _id: null, accounts: { $sum: 1 }, wallet: { $sum: "$wallet" }, bank: { $sum: "$bank" } } },
	]).exec();

	const [richest] = await getLeaderboard(guildId, 1);

	return {
		accounts: totals?.accounts ?? 0,
		wallet: totals?.wallet ?? 0,
		bank: totals?.bank ?? 0,
		richest: richest ?? null,
	};
}

/** Takes the price and gives what it buys in one update; false when that does not fit the account or is not affordable. */
async function sell(
	guildId: string,
	userId: string,
	price: number,
	fits: QueryFilter<EconomyAccount>,
	gives: UpdateQuery<EconomyAccount>,
): Promise<boolean> {
	refuseNegative(price);
	const result = await Economy.updateOne(
		{ ...fits, guildId, userId, ...(price > 0 ? { wallet: { $gte: price } } : {}) },
		{ ...gives, $inc: { ...gives.$inc, wallet: -price } },
	).exec();
	return result.matchedCount === 1;
}

/** Sells an item that stacks; false when it is not affordable. */
export async function buyItem(
	guildId: string,
	userId: string,
	item: Omit<InventoryItem, "purchasedAt">,
	price: number,
): Promise<boolean> {
	const { itemId, quantity } = item;
	const stack = (): Promise<boolean> =>
		sell(guildId, userId, price, { "inventory.itemId": itemId }, { $inc: { "inventory.$.quantity": quantity } });
	// Pushed only while the item is still missing, so two first purchases at once cannot make two rows of it.
	const push = (): Promise<boolean> =>
		sell(
			guildId,
			userId,
			price,
			{ "inventory.itemId": { $ne: itemId } },
			{ $push: { inventory: { ...item, purchasedAt: new Date() } } },
		);

	// A push refused because the row now exists, or a stack that missed a row used up meanwhile, lands next round.
	return (await stack()) || (await push()) || (await stack()) || (await push());
}

/** Conditional removal, so an item cannot be consumed twice concurrently. */
export async function removeInventoryItem(
	guildId: string,
	userId: string,
	itemId: string,
	quantity = 1,
): Promise<EconomyAccount | null> {
	const updated = await Economy.findOneAndUpdate(
		{ guildId, userId, inventory: { $elemMatch: { itemId, quantity: { $gte: quantity } } } },
		{ $inc: { "inventory.$.quantity": -quantity } },
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();

	if (!updated) return null;

	await clearUsedUp(guildId, userId);
	return findAccount(guildId, userId);
}

async function clearUsedUp(guildId: string, userId: string): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $pull: { inventory: { quantity: { $lte: 0 } } } }).exec();
}

/** Sells a tool, of which one is any use; false when it is owned or not affordable. */
export async function buyTool(
	guildId: string,
	userId: string,
	item: Omit<InventoryItem, "purchasedAt" | "quantity">,
	price: number,
): Promise<boolean> {
	const owned = { $elemMatch: { itemId: item.itemId, quantity: { $gt: 0 } } };
	return sell(
		guildId,
		userId,
		price,
		{ inventory: { $not: owned } },
		{ $push: { inventory: { ...item, quantity: 1, purchasedAt: new Date() } } },
	);
}

const ROOM_FOR_UPGRADE = { bankUpgrades: { $not: { $gte: ECONOMY.bankUpgradeMax } } };

/** Sells and fits an upgrade; false once the bank has them all, or when it is not affordable. */
export async function buyBankUpgrade(guildId: string, userId: string, price: number): Promise<boolean> {
	return sell(guildId, userId, price, ROOM_FOR_UPGRADE, { $inc: { bankUpgrades: 1 } });
}

/** Fits an upgrade held in the inventory; false once the bank has them all. */
export async function fitBankUpgrade(guildId: string, userId: string, heldItemId: string): Promise<boolean> {
	const result = await Economy.updateOne(
		{ ...ROOM_FOR_UPGRADE, guildId, userId, inventory: { $elemMatch: { itemId: heldItemId, quantity: { $gte: 1 } } } },
		{ $inc: { bankUpgrades: 1, "inventory.$.quantity": -1 } },
	).exec();
	if (result.modifiedCount === 0) return false;

	await clearUsedUp(guildId, userId);
	return true;
}

export async function setAccountFields(
	guildId: string,
	userId: string,
	fields: Partial<EconomyAccount>,
): Promise<EconomyAccount> {
	return Economy.findOneAndUpdate(
		{ guildId, userId },
		{ $set: fields },
		{ ...LEAN, upsert: true },
	).exec() as Promise<EconomyAccount>;
}

type Slot = "house" | "pet";

const SLOT_ID = { house: "house.houseId", pet: "pet.petId" } as const satisfies Record<Slot, string>;

/** Sells what fills an empty house or pet slot; false when it was filled meanwhile, or is not affordable. */
export async function fillSlot<S extends Slot>(
	guildId: string,
	userId: string,
	slot: S,
	value: NonNullable<EconomyAccount[S]>,
	price: number,
): Promise<boolean> {
	return sell(guildId, userId, price, { [slot]: null }, { $set: { [slot]: value } });
}

/** Empties the slot for `refund` only while it still holds `id`, so a sale or a rehome pressed twice pays out once. */
export async function emptySlot(
	guildId: string,
	userId: string,
	slot: Slot,
	id: string,
	refund: number,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, [SLOT_ID[slot]]: id },
		{ $set: { [slot]: null }, $inc: { wallet: refund } },
	).exec();
	return result.modifiedCount === 1;
}

/**
 * Changes the pet's own fields, for `price`, only while it is still the same pet, so a feed cannot bring back a rehomed
 * one; false when it is not, or when that is not affordable.
 */
export async function updatePet(
	guildId: string,
	userId: string,
	petId: string,
	fields: Partial<Omit<Pet, "petId">>,
	price = 0,
): Promise<boolean> {
	const changes = Object.fromEntries(Object.entries(fields).map(([field, value]) => [`pet.${field}`, value]));
	return sell(guildId, userId, price, { [SLOT_ID.pet]: petId }, { $set: changes });
}

/** Sells a business unless it is already owned; false when it is, or when it is not affordable. */
export async function addBusiness(
	guildId: string,
	userId: string,
	business: EconomyAccount["businesses"][number],
	price: number,
): Promise<boolean> {
	return sell(
		guildId,
		userId,
		price,
		{ "businesses.businessId": { $ne: business.businessId } },
		{ $push: { businesses: business } },
	);
}

/** Moves `lastDaily` on only from the value it was read at, so two claims racing cannot both be paid. */
export async function claimDailySlot(
	guildId: string,
	userId: string,
	readAt: Date | null,
	at: Date,
	streak: number,
	reward: number,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, lastDaily: readAt },
		{ $set: { lastDaily: at, dailyStreak: streak }, $inc: { wallet: reward } },
	).exec();
	return result.modifiedCount === 1;
}

export async function resetGuildEconomy(guildId: string): Promise<number> {
	const result = await Economy.deleteMany({ guildId }).exec();
	return result.deletedCount;
}
