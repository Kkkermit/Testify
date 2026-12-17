import { BotSettingsConfig, type BotSettingsRecord } from "@database/models/botSettings.schema";
import { ReadCache } from "@database/readCache.util";
import { ACTIVITY_DEFAULTS, type ActivitySettings, type ActivitySettingsPatch } from "@testify/shared";

/** The owner's bot-wide settings; read on every `/play`, so cached like a server's prefix and cleared on each write. */

const SCOPE = "GLOBAL";

export type StoredBotSettings = Pick<BotSettingsRecord, "musicSources" | "activity"> | null;

const cache = new ReadCache<StoredBotSettings>();

export async function getBotSettings(): Promise<StoredBotSettings> {
	return cache.read(SCOPE, () =>
		BotSettingsConfig.findOne({ scope: SCOPE })
			.select("musicSources activity")
			.lean<Pick<BotSettingsRecord, "musicSources" | "activity">>()
			.exec(),
	);
}

/** What the audit trail records, with a switch the row has never stored read as its default, in this one place. */
export async function getActivitySettings(): Promise<ActivitySettings> {
	return { ...ACTIVITY_DEFAULTS, ...(await getBotSettings())?.activity };
}

export async function saveActivitySettings(changes: ActivitySettingsPatch, updatedBy: string): Promise<void> {
	const set = Object.fromEntries(Object.entries(changes).map(([key, value]) => [`activity.${key}`, value]));
	try {
		await BotSettingsConfig.updateOne(
			{ scope: SCOPE },
			{ $set: { ...set, updatedBy } },
			{ upsert: true, setDefaultsOnInsert: true },
		).exec();
	} finally {
		cache.forget(SCOPE);
	}
}

export async function saveBotSettings(
	changes: Partial<Pick<BotSettingsRecord, "musicSources">>,
	updatedBy: string | null,
): Promise<void> {
	try {
		await BotSettingsConfig.findOneAndUpdate(
			{ scope: SCOPE },
			{ $set: { ...changes, updatedBy } },
			{ upsert: true, returnDocument: "after", lean: true, setDefaultsOnInsert: true },
		).exec();
	} finally {
		cache.forget(SCOPE);
	}
}
