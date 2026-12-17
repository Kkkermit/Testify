import { type QueryFilter, Types } from "mongoose";
import { DmLog, type DmLogEntry } from "@database/models/moderation.schema";
import { Profile, type UserProfile } from "@database/models/profile.schema";

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

export async function getProfile(userId: string): Promise<UserProfile | null> {
	return Profile.findOne({ userId }).lean<UserProfile>().exec();
}

export async function saveProfile(
	userId: string,
	fields: Partial<Omit<UserProfile, "userId" | "createdAt" | "updatedAt">>,
): Promise<UserProfile> {
	return Profile.findOneAndUpdate({ userId }, { $set: fields }, UPSERT).exec() as Promise<UserProfile>;
}

export async function deleteProfile(userId: string): Promise<boolean> {
	return (await Profile.deleteOne({ userId }).exec()).deletedCount > 0;
}

/** Kept for the owner console, and for the DM log channel's buttons; never one in an open mod mail conversation. */
export async function recordDirectMessage(entry: {
	messageId: string;
	authorId: string;
	authorTag: string;
	content: string;
	attachmentUrls: string[];
}): Promise<void> {
	await DmLog.updateOne(
		{ messageId: entry.messageId },
		{
			$set: {
				authorId: entry.authorId,
				authorTag: entry.authorTag,
				content: entry.content,
				hasAttachments: entry.attachmentUrls.length > 0,
				attachmentUrls: entry.attachmentUrls,
			},
		},
		{ upsert: true, setDefaultsOnInsert: true },
	).exec();
}

export async function attachDirectMessagePost(messageId: string, postId: string): Promise<void> {
	await DmLog.updateOne({ messageId }, { $set: { postId } }).exec();
}

type StoredDirectMessage = Pick<DmLogEntry, "authorId" | "authorTag" | "content" | "attachmentUrls" | "createdAt"> & {
	_id: Types.ObjectId;
};

const SHOWN = { authorId: 1, authorTag: 1, content: 1, attachmentUrls: 1, createdAt: 1 } as const;

/** The direct message a log post was made from, looked up by the post; an older record was keyed by the post itself. */
export async function findDirectMessage(postId: string): Promise<StoredDirectMessage | null> {
	return DmLog.findOne({ $or: [{ postId }, { messageId: postId }] }, SHOWN)
		.lean<StoredDirectMessage>()
		.exec();
}

export async function findDirectMessageById(id: string): Promise<StoredDirectMessage | null> {
	return DmLog.findById(id, SHOWN).lean<StoredDirectMessage>().exec();
}

/** Newest first, a page at a time after `before`, from everybody or from one person. */
export async function directMessagePage(
	query: { user?: string | undefined; before?: string | undefined },
	perPage: number,
): Promise<{ messages: StoredDirectMessage[]; nextBefore: string | null }> {
	const filter: QueryFilter<DmLogEntry> = {};
	if (query.user !== undefined) filter.authorId = query.user;
	if (query.before !== undefined) filter._id = { $lt: new Types.ObjectId(query.before) };

	const found = await DmLog.find(filter, SHOWN)
		.sort({ _id: -1 })
		.limit(perPage + 1)
		.lean<StoredDirectMessage[]>()
		.exec();
	const messages = found.slice(0, perPage);
	return {
		messages,
		nextBefore: found.length > perPage ? (messages.at(-1)?._id.toHexString() ?? null) : null,
	};
}
