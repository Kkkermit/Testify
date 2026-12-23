import { Welcome, type WelcomeSettings } from "@database/models/welcome.schema";
import { UPSERT } from "@database/query.util";

/** The greeting new members get, so null while it is off; `evenIfOff` reads the words kept for turning it on again. */
export async function getWelcome(guildId: string, { evenIfOff = false } = {}): Promise<WelcomeSettings | null> {
	return Welcome.findOne(evenIfOff ? { guildId } : { guildId, enabled: { $ne: false } })
		.lean<WelcomeSettings>()
		.exec();
}

/** Partial update, so the panel can change one setting without resending the rest; it turns the greeting on unless told not to. */
export async function saveWelcome(
	guildId: string,
	patch: Partial<Pick<WelcomeSettings, "enabled" | "channelId" | "message" | "style" | "background">>,
): Promise<WelcomeSettings> {
	return Welcome.findOneAndUpdate(
		{ guildId },
		{ $set: { enabled: true, ...patch } },
		UPSERT,
	).exec() as Promise<WelcomeSettings>;
}

export async function disableWelcome(guildId: string): Promise<boolean> {
	return (await Welcome.updateOne({ guildId }, { $set: { enabled: false } }).exec()).modifiedCount > 0;
}

export async function purgeWelcome(guildId: string): Promise<void> {
	await Welcome.deleteMany({ guildId }).exec();
}
