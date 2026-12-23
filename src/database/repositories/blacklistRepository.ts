import { type Types } from "mongoose";
import { CACHE } from "@config/constants";
import { Blacklist, type BlacklistEntry } from "@database/models/moderation.schema";
import { UPSERT } from "@database/query.util";
import { ReadCache } from "@database/readCache.util";

/** The blacklist gate runs before every command on both surfaces, so each answer is cached briefly. */
const cache = new ReadCache<BlacklistEntry | null>(CACHE.blacklistTtlMs);

type StoredEntry = Pick<BlacklistEntry, "userId"> & Partial<BlacklistEntry> & { _id: Types.ObjectId };

/** The JavaScript bot saved no dates, and not always a reason. */
function toEntry({ _id, userId, reason, createdAt, updatedAt }: StoredEntry): BlacklistEntry {
	const added = createdAt ?? _id.getTimestamp();
	return { userId, reason: reason ?? "No reason provided", createdAt: added, updatedAt: updatedAt ?? added };
}

export async function findBlacklistEntry(userId: string): Promise<BlacklistEntry | null> {
	return cache.read(userId, async () => {
		const stored = await Blacklist.findOne({ userId }).lean<StoredEntry>().exec();
		return stored === null ? null : toEntry(stored);
	});
}

export async function addToBlacklist(userId: string, reason: string): Promise<BlacklistEntry> {
	try {
		const stored = await Blacklist.findOneAndUpdate(
			{ userId },
			{ $set: { reason }, $setOnInsert: { userId } },
			UPSERT,
		).exec();
		return toEntry(stored as StoredEntry);
	} finally {
		cache.forget(userId);
	}
}

export async function removeFromBlacklist(userId: string): Promise<boolean> {
	try {
		return (await Blacklist.deleteOne({ userId }).exec()).deletedCount > 0;
	} finally {
		cache.forget(userId);
	}
}

export async function listBlacklist(limit = 100): Promise<BlacklistEntry[]> {
	const stored = await Blacklist.find().sort({ createdAt: -1 }).limit(limit).lean<StoredEntry[]>().exec();
	return stored.map(toEntry);
}

export async function countBlacklist(): Promise<number> {
	return Blacklist.countDocuments().exec();
}

export function clearBlacklistCache(): void {
	cache.clear();
}
