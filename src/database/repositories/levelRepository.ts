import { LEVELLING } from "@config/constants";
import { LevelConfig, type LevelSettings, UserLevel, type UserLevelRecord } from "@database/models/levelling.schema";
import { ReadCache } from "@database/readCache.util";

const LEAN = { lean: true as const, returnDocument: "after" as const };

/** Read on every message. */
const cache = new ReadCache<LevelSettings | null>();

export async function getLevelSettings(guildId: string): Promise<LevelSettings | null> {
	return cache.read(guildId, () => LevelConfig.findOne({ guildId }).lean<LevelSettings>().exec());
}

export async function saveLevelSettings(
	guildId: string,
	settings: Partial<Omit<LevelSettings, "guildId" | "createdAt" | "updatedAt">>,
): Promise<LevelSettings> {
	try {
		return (await LevelConfig.findOneAndUpdate(
			{ guildId },
			{ $set: settings, $setOnInsert: { guildId } },
			{ ...LEAN, upsert: true, setDefaultsOnInsert: true },
		).exec()) as LevelSettings;
	} finally {
		cache.forget(guildId);
	}
}

export async function deleteLevelSettings(guildId: string): Promise<boolean> {
	const result = await LevelConfig.deleteOne({ guildId }).exec();
	cache.forget(guildId);
	return result.deletedCount > 0;
}

export async function getUserLevel(guildId: string, userId: string): Promise<UserLevelRecord | null> {
	return UserLevel.findOne({ guildId, userId }).lean<UserLevelRecord>().exec();
}

interface XpResult {
	record: UserLevelRecord;
	levelledUp: boolean;
	previousLevel: number;
}

/** The per-user message cooldown is in the query filter, so spam cannot farm XP. */
export async function awardXp(
	guildId: string,
	userId: string,
	amount: number,
	cooldownMs: number = LEVELLING.messageCooldownMs,
): Promise<XpResult | null> {
	const threshold = new Date(Date.now() - cooldownMs);
	const award = (): Promise<UserLevelRecord | null> =>
		UserLevel.findOneAndUpdate(
			{ guildId, userId, $or: [{ lastMessageAt: null }, { lastMessageAt: { $lte: threshold } }] },
			{ $inc: { xp: amount }, $set: { lastMessageAt: new Date() } },
			LEAN,
		)
			.lean<UserLevelRecord>()
			.exec();

	let updated = await award();
	// Not an upsert: one refused for every message sent while cooling down fills MongoDB's own log with warnings.
	if (updated === null && (await UserLevel.exists({ guildId, userId })) === null) {
		await UserLevel.updateOne({ guildId, userId }, { $setOnInsert: { guildId, userId } }, { upsert: true }).exec();
		updated = await award();
	}
	if (updated === null) return null;

	const previousLevel = updated.level;
	const level = levelFromXp(updated.xp);
	if (level !== updated.level) {
		const synced = await UserLevel.findOneAndUpdate({ guildId, userId }, { $set: { level } }, LEAN)
			.lean<UserLevelRecord>()
			.exec();
		return { record: synced ?? { ...updated, level }, levelledUp: level > previousLevel, previousLevel };
	}

	return { record: updated, levelledUp: false, previousLevel };
}

/** The curve inverted, then nudged past any rounding, since `/give xp` can add 2^53 at a time. */
export function levelFromXp(xp: number): number {
	if (!Number.isFinite(xp) || xp < LEVELLING.xpForLevel(1)) return 0;

	let level = Math.floor(Math.sqrt(xp / LEVELLING.xpForLevel(1)));
	while (level > 0 && LEVELLING.xpForLevel(level) > xp) level -= 1;
	while (LEVELLING.xpForLevel(level + 1) <= xp) level += 1;
	return level;
}

export async function setLevel(guildId: string, userId: string, level: number): Promise<UserLevelRecord> {
	return UserLevel.findOneAndUpdate(
		{ guildId, userId },
		{ $set: { level, xp: LEVELLING.xpForLevel(level) }, $setOnInsert: { guildId, userId } },
		{ ...LEAN, upsert: true, setDefaultsOnInsert: true },
	).exec() as Promise<UserLevelRecord>;
}

export async function addXp(guildId: string, userId: string, amount: number): Promise<UserLevelRecord> {
	const updated = (await UserLevel.findOneAndUpdate(
		{ guildId, userId },
		{ $inc: { xp: amount }, $setOnInsert: { guildId, userId } },
		{ ...LEAN, upsert: true, setDefaultsOnInsert: true },
	).exec()) as UserLevelRecord;

	return (
		(await UserLevel.findOneAndUpdate({ guildId, userId }, { $set: { level: levelFromXp(updated.xp) } }, LEAN)
			.lean<UserLevelRecord>()
			.exec()) ?? updated
	);
}

/** `_id` last so the order is total: level and XP tie constantly, and `skip` on a partial order repeats rows. */
export async function getLevelLeaderboard(guildId: string, limit: number, skip = 0): Promise<UserLevelRecord[]> {
	return UserLevel.find({ guildId })
		.sort({ level: -1, xp: -1, _id: 1 })
		.skip(skip)
		.limit(limit)
		.lean<UserLevelRecord[]>()
		.exec();
}

export async function countRanked(guildId: string): Promise<number> {
	return UserLevel.countDocuments({ guildId }).exec();
}

export async function getRank(guildId: string, userId: string): Promise<number | null> {
	return (await getLevelStanding(guildId, userId))?.rank ?? null;
}

/** Somebody's level and XP and where they rank, or null before they have earned any. */
export async function getLevelStanding(
	guildId: string,
	userId: string,
): Promise<{ level: number; xp: number; rank: number } | null> {
	const record = await getUserLevel(guildId, userId);
	if (!record) return null;

	const ahead = await UserLevel.countDocuments({
		guildId,
		$or: [{ level: { $gt: record.level } }, { level: record.level, xp: { $gt: record.xp } }],
	}).exec();

	return { level: record.level, xp: record.xp, rank: ahead + 1 };
}

export async function resetGuildLevels(guildId: string): Promise<number> {
	const result = await UserLevel.deleteMany({ guildId }).exec();
	return result.deletedCount;
}
