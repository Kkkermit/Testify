import { randomInt } from "node:crypto";
import {
	type PendingVerification,
	PendingVerify,
	VerifyConfig,
	type VerifySettings,
} from "@database/models/verification.schema";
import { UPSERT } from "@database/query.util";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateCode(length = 6): string {
	let code = "";
	for (let index = 0; index < length; index += 1) {
		code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
	}
	return code;
}

export type StoredVerifyConfig = Omit<VerifySettings, "verifiedIds"> & { verifiedCount: number };

/** Everybody ever verified is counted by the database, never sent. */
export async function getVerifyConfig(guildId: string): Promise<StoredVerifyConfig | null> {
	const [config] = await VerifyConfig.aggregate<StoredVerifyConfig>([
		{ $match: { guildId } },
		{ $set: { verifiedCount: { $size: { $ifNull: ["$verifiedIds", []] } } } },
		{ $unset: "verifiedIds" },
	]).exec();
	return config ?? null;
}

export async function saveVerifyConfig(
	guildId: string,
	fields: Partial<Omit<VerifySettings, "guildId" | "createdAt" | "updatedAt">>,
): Promise<VerifySettings> {
	return VerifyConfig.findOneAndUpdate({ guildId }, { $set: fields }, UPSERT).exec() as Promise<VerifySettings>;
}

export async function deleteVerifyConfig(guildId: string): Promise<boolean> {
	await PendingVerify.deleteMany({ guildId }).exec();
	return (await VerifyConfig.deleteOne({ guildId }).exec()).deletedCount > 0;
}

export async function markVerified(guildId: string, userId: string): Promise<void> {
	await VerifyConfig.updateOne({ guildId }, { $addToSet: { verifiedIds: userId } }).exec();
	await PendingVerify.deleteOne({ guildId, userId }).exec();
}

/** A new code moves `createdAt`, which the sweep counts from; timestamps make it immutable unless told otherwise. */
export async function issueCode(guildId: string, userId: string): Promise<string> {
	const code = generateCode();
	await PendingVerify.findOneAndUpdate(
		{ guildId, userId },
		{ $set: { code, createdAt: new Date() } },
		{ ...UPSERT, overwriteImmutable: true },
	).exec();
	return code;
}

export async function getPendingCode(guildId: string, userId: string): Promise<PendingVerification | null> {
	return PendingVerify.findOne({ guildId, userId }).lean<PendingVerification>().exec();
}
