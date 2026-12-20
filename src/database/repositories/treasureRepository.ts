import { TreasureConfig, type TreasureConfigSettings } from "@database/models/treasure.schema";
import { UPSERT } from "@database/query.util";

export async function getTreasureConfig(guildId: string): Promise<TreasureConfigSettings | null> {
	return TreasureConfig.findOne({ guildId }).lean<TreasureConfigSettings>().exec();
}

export async function saveTreasureConfig(
	guildId: string,
	fields: Partial<Omit<TreasureConfigSettings, "guildId" | "createdAt" | "updatedAt">> & { lastModifiedBy: string },
): Promise<TreasureConfigSettings> {
	return TreasureConfig.findOneAndUpdate(
		{ guildId },
		{ $set: fields, $setOnInsert: { guildId, createdBy: fields.lastModifiedBy } },
		UPSERT,
	).exec() as Promise<TreasureConfigSettings>;
}

export async function purgeTreasure(guildId: string): Promise<void> {
	await TreasureConfig.deleteMany({ guildId }).exec();
}
