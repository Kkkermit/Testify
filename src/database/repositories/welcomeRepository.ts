import { mongo } from "mongoose";
import { Welcome, type WelcomeSettings } from "@database/models/welcome.schema";
import { UPSERT } from "@database/query.util";

/** A lean read returns the picture as BSON's `Binary`, not a Buffer. */
function readable(settings: WelcomeSettings): WelcomeSettings {
	const { background } = settings;
	const data: unknown = background?.data;
	if (!background || !(data instanceof mongo.Binary)) return settings;

	return { ...settings, background: { ...background, data: Buffer.from(data.value()) } };
}

/**
 * The greeting new members get, so null while it is off; `evenIfOff` reads the words kept for turning it on again.
 * `picture: false` leaves the background's bytes, up to 4 MB, in the database and its name and type in the answer.
 */
export async function getWelcome(
	guildId: string,
	{ evenIfOff = false, picture = true } = {},
): Promise<WelcomeSettings | null> {
	const stored = await Welcome.findOne(
		evenIfOff ? { guildId } : { guildId, enabled: { $ne: false } },
		picture ? {} : { "background.data": 0 },
	)
		.lean<WelcomeSettings>()
		.exec();
	return stored === null ? null : readable(stored);
}

/** Partial update, so the panel can change one setting without resending the rest; it turns the greeting on unless told not to. */
export async function saveWelcome(
	guildId: string,
	patch: Partial<Pick<WelcomeSettings, "enabled" | "channelId" | "message" | "style" | "background">>,
): Promise<WelcomeSettings> {
	const update = { $set: { enabled: true, ...patch } };
	return readable((await Welcome.findOneAndUpdate({ guildId }, update, UPSERT).exec()) as WelcomeSettings);
}

export async function disableWelcome(guildId: string): Promise<void> {
	await Welcome.updateOne({ guildId }, { $set: { enabled: false } }).exec();
}

export async function purgeWelcome(guildId: string): Promise<void> {
	await Welcome.deleteMany({ guildId }).exec();
}
