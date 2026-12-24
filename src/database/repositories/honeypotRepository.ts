import { HoneypotConfig, type HoneypotRecord } from "@database/models/honeypot.schema";
import { ReadCache } from "@database/readCache.util";

export type StoredHoneypot = Omit<HoneypotRecord, "guildId" | "updatedBy" | "createdAt" | "updatedAt">;

const FIELDS =
	"enabled channelId exemptPermission cleanupHours message warningChannelId warningMessageId caught lastCaughtAt";

/** Asked on every message in the server, so the answer is cached and replaced on every write. */
const cache = new ReadCache<StoredHoneypot | null>();

export async function getHoneypot(guildId: string): Promise<StoredHoneypot | null> {
	return cache.read(guildId, () => HoneypotConfig.findOne({ guildId }).select(FIELDS).lean<StoredHoneypot>().exec());
}

export async function saveHoneypot(
	guildId: string,
	changes: Partial<Omit<StoredHoneypot, "caught" | "lastCaughtAt">>,
	updatedBy: string | null,
): Promise<StoredHoneypot> {
	try {
		return await HoneypotConfig.findOneAndUpdate(
			{ guildId },
			{ $set: { ...changes, updatedBy } },
			{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true },
		)
			.select(FIELDS)
			.lean<StoredHoneypot>()
			.exec();
	} finally {
		cache.forget(guildId);
	}
}

/** Where the warning is now, which is not a change a manager made. */
export async function setHoneypotWarning(
	guildId: string,
	warning: { channelId: string; messageId: string } | null,
): Promise<void> {
	try {
		await HoneypotConfig.updateOne(
			{ guildId },
			{ $set: { warningChannelId: warning?.channelId ?? null, warningMessageId: warning?.messageId ?? null } },
		).exec();
	} finally {
		cache.forget(guildId);
	}
}

export async function countHoneypotCatch(guildId: string, at: Date = new Date()): Promise<void> {
	try {
		await HoneypotConfig.updateOne({ guildId }, { $inc: { caught: 1 }, $set: { lastCaughtAt: at } }).exec();
	} finally {
		cache.forget(guildId);
	}
}

export async function purgeHoneypot(guildId: string): Promise<void> {
	await HoneypotConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearHoneypotCache(): void {
	cache.clear();
}
