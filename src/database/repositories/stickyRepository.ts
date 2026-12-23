import { Sticky, type StickyMessage } from "@database/models/sticky.schema";
import { UPSERT } from "@database/query.util";

export async function listSticky(guildId: string): Promise<StickyMessage[]> {
	return Sticky.find({ guildId }).lean<StickyMessage[]>().exec();
}

export async function setSticky(
	guildId: string,
	channelId: string,
	message: string,
	cap: number,
): Promise<StickyMessage> {
	return Sticky.findOneAndUpdate(
		{ guildId, channelId },
		{ $set: { message, cap }, $setOnInsert: { count: 0, lastMessageId: null } },
		UPSERT,
	).exec() as Promise<StickyMessage>;
}

export async function removeSticky(guildId: string, channelId: string): Promise<StickyMessage | null> {
	return Sticky.findOneAndDelete({ guildId, channelId }).lean<StickyMessage>().exec();
}

/** Claims the "time to repost" transition atomically so the sticky cannot double-post. */
export async function bumpSticky(guildId: string, channelId: string): Promise<StickyMessage | null> {
	const record = await Sticky.findOneAndUpdate(
		{ guildId, channelId },
		{ $inc: { count: 1 } },
		{ returnDocument: "after", lean: true },
	)
		.lean<StickyMessage>()
		.exec();

	if (!record || record.count < record.cap) return null;

	return Sticky.findOneAndUpdate(
		{ guildId, channelId, count: { $gte: record.cap } },
		{ $set: { count: 0 } },
		{ returnDocument: "after", lean: true },
	)
		.lean<StickyMessage>()
		.exec();
}

/** Returns the sticky as it was before the swap. */
export async function swapStickyMessageId(
	guildId: string,
	channelId: string,
	messageId: string,
): Promise<StickyMessage | null> {
	return Sticky.findOneAndUpdate(
		{ guildId, channelId },
		{ $set: { lastMessageId: messageId } },
		{ returnDocument: "before", lean: true },
	)
		.lean<StickyMessage>()
		.exec();
}

export async function purgeSticky(guildId: string): Promise<void> {
	await Sticky.deleteMany({ guildId }).exec();
}
