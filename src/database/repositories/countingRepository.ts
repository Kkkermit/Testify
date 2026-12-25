import { Counting, type CountingSettings } from "@database/models/counting.schema";
import { UPSERT } from "@database/query.util";
import { ReadCache } from "@database/readCache.util";

/** Whether a server counts at all, asked on every message; the count itself is always read fresh. */
const counts = new ReadCache<boolean>();

export async function getCounting(guildId: string): Promise<CountingSettings | null> {
	if (!(await counts.read(guildId, async () => (await Counting.exists({ guildId })) !== null))) return null;
	return Counting.findOne({ guildId }).lean<CountingSettings>().exec();
}

export async function setCounting(guildId: string, channelId: string, maxCount: number): Promise<CountingSettings> {
	try {
		return (await Counting.findOneAndUpdate(
			{ guildId },
			{ $set: { channelId, maxCount }, $setOnInsert: { count: 0, lastUserId: null } },
			UPSERT,
		).exec()) as CountingSettings;
	} finally {
		counts.forget(guildId);
	}
}

export async function disableCounting(guildId: string): Promise<boolean> {
	const result = await Counting.deleteOne({ guildId }).exec();
	counts.forget(guildId);
	return result.deletedCount > 0;
}

/** The expected count and the not-the-same-user rule are in the filter, so two messages at once cannot both count. */
export async function advanceCount(
	guildId: string,
	expected: number,
	userId: string,
): Promise<CountingSettings | null> {
	return Counting.findOneAndUpdate(
		{ guildId, count: expected - 1, lastUserId: { $ne: userId } },
		{ $set: { count: expected, lastUserId: userId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<CountingSettings>()
		.exec();
}

/** Given `from`, only resets a count still there, so a number judged against an old count cannot undo a new one. */
export async function resetCount(guildId: string, from?: number): Promise<boolean> {
	const filter = from === undefined ? { guildId } : { guildId, count: from };
	const result = await Counting.updateOne(filter, { $set: { count: 0, lastUserId: null } }).exec();
	return result.matchedCount > 0;
}

export async function purgeCounting(guildId: string): Promise<void> {
	await Counting.deleteMany({ guildId }).exec();
	counts.forget(guildId);
}
