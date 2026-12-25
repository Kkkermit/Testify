import { VoiceCounter, type VoiceCounterSettings } from "@database/models/voiceCounter.schema";
import { UPSERT } from "@database/query.util";
import { type VoiceStatsPatch } from "@testify/shared";

export async function getVoiceCounter(guildId: string): Promise<VoiceCounterSettings | null> {
	return VoiceCounter.findOne({ guildId }).lean<VoiceCounterSettings>().exec();
}

export async function setVoiceCounter(guildId: string, patch: VoiceStatsPatch): Promise<VoiceCounterSettings> {
	return VoiceCounter.findOneAndUpdate({ guildId }, { $set: patch }, UPSERT).exec() as Promise<VoiceCounterSettings>;
}

export async function purgeVoiceCounter(guildId: string): Promise<void> {
	await VoiceCounter.deleteMany({ guildId }).exec();
}
