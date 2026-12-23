import { DAY_MS, HOUR_MS, WEEK_MS } from "@config/constants";
import { Lottery, type LotteryDraw, type LotteryFrequency, type LotteryRecord } from "@database/models/lottery.schema";
import { UPSERT } from "@database/query.util";

export function intervalFor(frequency: LotteryFrequency): number {
	switch (frequency) {
		case "hourly":
			return HOUR_MS;
		case "daily":
			return DAY_MS;
		case "weekly":
			return WEEK_MS;
	}
}

export async function getLottery(guildId: string): Promise<LotteryRecord | null> {
	return Lottery.findOne({ guildId }).lean<LotteryRecord>().exec();
}

/** The pot holds what entrants paid, so changing the settings never touches it; a new lottery starts at its base. */
export async function saveLottery(
	guildId: string,
	fields: Omit<
		LotteryRecord,
		"guildId" | "entries" | "history" | "prizePool" | "createdBy" | "createdAt" | "updatedAt"
	>,
): Promise<LotteryRecord> {
	return Lottery.findOneAndUpdate(
		{ guildId },
		{
			$set: fields,
			$setOnInsert: { guildId, createdBy: fields.lastModifiedBy, prizePool: fields.basePrizePool },
		},
		UPSERT,
	).exec() as Promise<LotteryRecord>;
}

/** False when there is no lottery, since freezing one deleted a moment ago must not create it again. */
export async function freezeLottery(guildId: string, isFrozen: boolean, lastModifiedBy: string): Promise<boolean> {
	return (await Lottery.updateOne({ guildId }, { $set: { isFrozen, lastModifiedBy } }).exec()).matchedCount > 0;
}

export async function deleteLottery(guildId: string): Promise<boolean> {
	return (await Lottery.deleteOne({ guildId }).exec()).deletedCount > 0;
}

/** Adds tickets and grows the pool in one write, so entries cannot desynchronise from the pot. */
export async function addEntry(
	guildId: string,
	entry: { userId: string; userTag: string; tickets: number },
	feePaid: number,
): Promise<LotteryRecord | null> {
	const open = { guildId, isActive: true, isFrozen: false };
	const stack = (): Promise<LotteryRecord | null> =>
		Lottery.findOneAndUpdate(
			{ ...open, "entries.userId": entry.userId },
			{ $inc: { "entries.$.tickets": entry.tickets, prizePool: feePaid } },
			{ returnDocument: "after", lean: true },
		)
			.lean<LotteryRecord>()
			.exec();

	const stacked = await stack();
	if (stacked) return stacked;

	// Pushed only while the person has no entry, so two first entries at once cannot make two rows for them.
	const pushed = await Lottery.findOneAndUpdate(
		{ ...open, "entries.userId": { $ne: entry.userId } },
		{
			$push: { entries: { ...entry, enteredAt: new Date() } },
			$inc: { prizePool: feePaid },
		},
		{ returnDocument: "after", lean: true },
	)
		.lean<LotteryRecord>()
		.exec();

	return pushed ?? stack();
}

/** Claims a due draw by moving `nextDrawTime` on only from the time it was read at; the answer carries the new time. */
export async function claimDueDraw(now: Date = new Date()): Promise<LotteryRecord | null> {
	const due = await Lottery.findOne({ isActive: true, isFrozen: false, nextDrawTime: { $lte: now } })
		.lean<LotteryRecord>()
		.exec();
	if (!due) return null;

	const nextDrawTime = new Date(now.getTime() + intervalFor(due.frequency));

	return Lottery.findOneAndUpdate(
		{ guildId: due.guildId, nextDrawTime: due.nextDrawTime },
		{ $set: { nextDrawTime } },
		{ returnDocument: "after", lean: true },
	)
		.lean<LotteryRecord>()
		.exec();
}

/** Takes away only the tickets and pot that were drawn, so a ticket bought while the draw ran stays for the next one. */
export async function recordDraw(drawn: LotteryRecord, draw: LotteryDraw): Promise<void> {
	// A lean read applies no default, and a NaN here would be written into the pot for good.
	const base = Number.isFinite(drawn.basePrizePool) ? drawn.basePrizePool : 0;
	const drawnEntries = { $literal: drawn.entries };
	const theirs = { $filter: { input: drawnEntries, as: "old", cond: { $eq: ["$$old.userId", "$$entry.userId"] } } };

	await Lottery.updateOne(
		{ guildId: drawn.guildId },
		[
			{
				$set: {
					entries: {
						$map: {
							input: { $setDifference: ["$entries", drawnEntries] },
							as: "entry",
							in: {
								$mergeObjects: [
									"$$entry",
									{
										tickets: {
											$let: { vars: { theirs }, in: { $subtract: ["$$entry.tickets", { $sum: "$$theirs.tickets" }] } },
										},
									},
								],
							},
						},
					},
					prizePool: { $add: ["$prizePool", base - drawn.prizePool] },
					history: { $slice: [{ $concatArrays: ["$history", [{ $literal: draw }]] }, -25] },
				},
			},
		],
		{ updatePipeline: true },
	).exec();
}
