import { type QueryFilter, Types } from "mongoose";
import { DmLog, type DmLogEntry } from "@database/models/moderation.schema";
import { Profile, type UserProfile } from "@database/models/profile.schema";
import { UPSERT } from "@database/query.util";

/** As the JavaScript bot saved it. */
interface OldProfile extends Pick<UserProfile, "userId" | "about" | "createdAt"> {
	favouriteSong?: undefined;
	favoriteSong: string;
	favoriteGame?: string;
	birthday?: Date;
	hobbies?: string;
}

export async function getProfile(userId: string): Promise<UserProfile | null> {
	const profile = await Profile.findOne({ userId }).lean<UserProfile | OldProfile>().exec();
	if (profile === null || profile.favouriteSong !== undefined) return profile;

	return {
		userId,
		about: profile.about,
		favouriteSong: profile.favoriteSong,
		favouriteGame: profile.favoriteGame ?? null,
		hobbies: profile.hobbies ?? null,
		birthday: profile.birthday ?? null,
		createdAt: profile.createdAt,
		updatedAt: profile.createdAt,
	};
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

/** A record as stored: the JavaScript bot wrote `timestamp` rather than `createdAt`, and no tag or attachment list. */
interface DirectMessageRecord extends Partial<
	Pick<DmLogEntry, "authorTag" | "content" | "attachmentUrls" | "createdAt">
> {
	_id: Types.ObjectId;
	authorId: string;
	timestamp?: unknown;
}

const SHOWN = { authorId: 1, authorTag: 1, content: 1, attachmentUrls: 1, createdAt: 1, timestamp: 1 } as const;

/** Every read goes through this, so a record an older version wrote reads like one written now. */
export function shownDirectMessage(record: DirectMessageRecord): StoredDirectMessage {
	const sentAt =
		record.createdAt instanceof Date
			? record.createdAt
			: record.timestamp instanceof Date
				? record.timestamp
				: record._id.getTimestamp();
	return {
		_id: record._id,
		authorId: record.authorId,
		authorTag: record.authorTag ?? null,
		content: record.content ?? "",
		attachmentUrls: record.attachmentUrls ?? [],
		createdAt: sentAt,
	};
}

/** The direct message a log post was made from, looked up by the post; an older record was keyed by the post itself. */
export async function findDirectMessage(postId: string): Promise<StoredDirectMessage | null> {
	const found = await DmLog.findOne({ $or: [{ postId }, { messageId: postId }] }, SHOWN)
		.lean<DirectMessageRecord>()
		.exec();
	return found === null ? null : shownDirectMessage(found);
}

export async function findDirectMessageById(id: string): Promise<StoredDirectMessage | null> {
	const found = await DmLog.findById(id, SHOWN).lean<DirectMessageRecord>().exec();
	return found === null ? null : shownDirectMessage(found);
}

/**
 * Gives every record without a `createdAt` one, from the JavaScript bot's `timestamp` or else from its id, and returns
 * how many it changed. The 90-day expiry index reads only `createdAt`, so until then such a record is never deleted.
 */
export async function dateUndatedDirectMessages(): Promise<number> {
	const result = await DmLog.collection.updateMany({ createdAt: { $not: { $type: "date" } } }, [
		{
			$set: {
				createdAt: { $cond: [{ $eq: [{ $type: "$timestamp" }, "date"] }, "$timestamp", { $toDate: "$_id" }] },
			},
		},
	]);
	return result.modifiedCount;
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
		.lean<DirectMessageRecord[]>()
		.exec();
	const messages = found.slice(0, perPage).map(shownDirectMessage);
	return {
		messages,
		nextBefore: found.length > perPage ? (messages.at(-1)?._id.toHexString() ?? null) : null,
	};
}
