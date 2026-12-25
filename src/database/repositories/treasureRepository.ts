import { TreasureConfig, type TreasureConfigSettings } from "@database/models/treasure.schema";
import { UPSERT } from "@database/query.util";
import { ReadCache } from "@database/readCache.util";

/** Read on every message. */
const cache = new ReadCache<TreasureConfigSettings | null>();

export async function getTreasureConfig(guildId: string): Promise<TreasureConfigSettings | null> {
	return cache.read(guildId, () => TreasureConfig.findOne({ guildId }).lean<TreasureConfigSettings>().exec());
}

export async function saveTreasureConfig(
	guildId: string,
	fields: Partial<Omit<TreasureConfigSettings, "guildId" | "createdAt" | "updatedAt">> & { lastModifiedBy: string },
): Promise<TreasureConfigSettings> {
	try {
		return (await TreasureConfig.findOneAndUpdate(
			{ guildId },
			{ $set: fields, $setOnInsert: { guildId, createdBy: fields.lastModifiedBy } },
			UPSERT,
		).exec()) as TreasureConfigSettings;
	} finally {
		cache.forget(guildId);
	}
}

export async function purgeTreasure(guildId: string): Promise<void> {
	await TreasureConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

/** After Delete my data, since a config names who set it up. */
export function clearTreasureCache(): void {
	cache.clear();
}
