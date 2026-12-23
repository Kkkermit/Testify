import { mongo } from "mongoose";
import { Welcome, type WelcomeSettings } from "@database/models/welcome.schema";
import { UPSERT } from "@database/query.util";

/** A lean read hands the picture back as BSON's own `Binary`, which has neither a Buffer's length nor its bytes. */
function readable(settings: WelcomeSettings): WelcomeSettings {
	const { background } = settings;
	const data: unknown = background?.data;
	if (!background || !(data instanceof mongo.Binary)) return settings;

	return { ...settings, background: { ...background, data: Buffer.from(data.value()) } };
}

export async function getWelcome(guildId: string): Promise<WelcomeSettings | null> {
	const stored = await Welcome.findOne({ guildId }).lean<WelcomeSettings>().exec();
	return stored === null ? null : readable(stored);
}

/** Partial update, so the panel can change one setting without resending the rest. */
export async function saveWelcome(
	guildId: string,
	patch: Partial<Pick<WelcomeSettings, "channelId" | "message" | "style" | "background">>,
): Promise<WelcomeSettings> {
	return readable((await Welcome.findOneAndUpdate({ guildId }, { $set: patch }, UPSERT).exec()) as WelcomeSettings);
}

export async function disableWelcome(guildId: string): Promise<boolean> {
	return (await Welcome.deleteOne({ guildId }).exec()).deletedCount > 0;
}

export async function purgeWelcome(guildId: string): Promise<void> {
	await Welcome.deleteMany({ guildId }).exec();
}
