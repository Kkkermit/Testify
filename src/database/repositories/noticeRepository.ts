import { isValidObjectId, Types } from "mongoose";
import { DAY_MS } from "@config/constants";
import { isDuplicateKey } from "@database/duplicateKey.util";
import {
	BotNotice,
	NoticeAck,
	NoticeReader,
	type NoticeReaderRecord,
	type NoticeRecord,
} from "@database/models/notice.schema";
import { ReadCache } from "@database/readCache.util";
import { type Notice, NOTICE_LIMITS, type NoticeInput, type NoticePatch } from "@testify/shared";

/** Written before notifications could end, a record has no `endsAt` at all. */
type Row = Omit<NoticeRecord, "endsAt"> & { _id: Types.ObjectId; endsAt?: Date | null };

const READER_KEEP_MS = NOTICE_LIMITS.readerDays * DAY_MS;

/** Asked after every command while any exist, so the list is held in memory and replaced on every write. */
const cache = new ReadCache<Notice[]>();
const EVERY_NOTICE = "all";

function toNotice(row: Row): Notice {
	return {
		id: row._id.toString(),
		title: row.title,
		body: row.body,
		tone: row.tone,
		publishedAt: row.publishedAt.toISOString(),
		endsAt: row.endsAt?.toISOString() ?? null,
		updatedAt: row.updatedAt.toISOString(),
	};
}

/** The TTL sweeps a minute or so late, so an end that has passed is asked about directly; `null` matches a missing field. */
function notEnded(now = new Date()): Record<string, unknown> {
	return { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] };
}

/** Every one not yet taken down, including those waiting to go up, newest first; readers are shown only the live ones. */
export async function listNotices(): Promise<Notice[]> {
	return cache.read(EVERY_NOTICE, async () => {
		const rows = await BotNotice.find(notEnded())
			.sort({ publishedAt: -1, _id: -1 })
			.limit(NOTICE_LIMITS.maxActive)
			.lean<Row[]>()
			.exec();
		return rows.map(toNotice);
	});
}

export async function findNotice(id: string): Promise<Notice | null> {
	if (!isValidObjectId(id)) return null;
	const row = await BotNotice.findById(id).lean<Row>().exec();
	return row === null ? null : toNotice(row);
}

/** Null once `maxActive` are up, so the panel that shows them all stays inside Discord's limits. */
export async function createNotice(input: NoticeInput, authorId: string): Promise<Notice | null> {
	try {
		if ((await BotNotice.countDocuments(notEnded()).exec()) >= NOTICE_LIMITS.maxActive) return null;
		const { startsAt, endsAt, ...words } = input;
		const row = await BotNotice.create({
			...words,
			authorId,
			publishedAt: startsAt === undefined ? new Date() : new Date(startsAt),
			endsAt: endsAt === undefined || endsAt === null ? null : new Date(endsAt),
		});
		return toNotice(row.toObject<Row>());
	} finally {
		cache.forget(EVERY_NOTICE);
	}
}

export async function updateNotice(id: string, change: NoticePatch): Promise<Notice | null> {
	if (!isValidObjectId(id)) return null;
	const { notifyAgain, startsAt, endsAt, ...fields } = change;
	const set: Record<string, unknown> = Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined),
	);
	if (startsAt !== undefined) set.publishedAt = new Date(startsAt);
	if (endsAt !== undefined) set.endsAt = endsAt === null ? null : new Date(endsAt);
	if (notifyAgain === true) set.publishedAt = new Date();

	try {
		const row = await BotNotice.findByIdAndUpdate(id, { $set: set }, { returnDocument: "after" }).lean<Row>().exec();
		if (row !== null && endsAt !== undefined) {
			await NoticeAck.updateMany({ noticeId: id }, { $set: { expiresAt: row.endsAt ?? null } }).exec();
		}
		return row === null ? null : toNotice(row);
	} finally {
		cache.forget(EVERY_NOTICE);
	}
}

export async function deleteNotice(id: string): Promise<boolean> {
	if (!isValidObjectId(id)) return false;
	try {
		const deleted = (await BotNotice.deleteOne({ _id: id }).exec()).deletedCount > 0;
		await NoticeAck.deleteMany({ noticeId: id }).exec();
		return deleted;
	} finally {
		cache.forget(EVERY_NOTICE);
	}
}

export type AckClaim = "claimed" | "already" | "gone";

type Ending = Pick<Row, "endsAt">;

/** The unique index refuses a second claim, so two at once count once; one not up is "gone". */
export async function claimNoticeAck(noticeId: string, userId: string, now = new Date()): Promise<AckClaim> {
	if (!isValidObjectId(noticeId)) return "gone";
	const notice = await BotNotice.findOne({ _id: noticeId, publishedAt: { $lte: now }, ...notEnded(now) }, { endsAt: 1 })
		.lean<Ending>()
		.exec();
	if (notice === null) return "gone";

	try {
		await NoticeAck.create({ noticeId, userId, at: now, expiresAt: notice.endsAt ?? null });
	} catch (error) {
		if (isDuplicateKey(error)) return "already";
		throw error;
	}

	// A removal that crossed the claim would otherwise leave this one behind its notification.
	if ((await BotNotice.exists({ _id: noticeId }).exec()) === null) {
		await NoticeAck.deleteOne({ noticeId, userId }).exec();
		return "gone";
	}
	return "claimed";
}

/** Puts right what a failed cleanup or crossing edits left: each end matches its notification's, and none outlives it. */
export async function tidyNoticeAcks(before = new Date()): Promise<void> {
	const notices = await BotNotice.find({}, { endsAt: 1 }).lean<(Ending & { _id: Types.ObjectId })[]>().exec();
	await Promise.all(
		notices.map(async ({ _id, endsAt = null }) =>
			NoticeAck.updateMany({ noticeId: _id, expiresAt: { $ne: endsAt } }, { $set: { expiresAt: endsAt } }).exec(),
		),
	);
	// One claimed while this runs is newer than `before`, whether or not its notification was read above.
	const kept = notices.map((notice) => notice._id);
	await NoticeAck.deleteMany({ noticeId: { $nin: kept }, at: { $lt: before } }).exec();
}

const objectIds = (ids: readonly string[]): Types.ObjectId[] =>
	ids.filter((id) => isValidObjectId(id)).map((id) => new Types.ObjectId(id));

export async function ackCounts(noticeIds: readonly string[]): Promise<Map<string, number>> {
	const ids = objectIds(noticeIds);
	if (ids.length === 0) return new Map();

	const rows = await NoticeAck.aggregate<{ _id: Types.ObjectId; count: number }>([
		{ $match: { noticeId: { $in: ids } } },
		{ $group: { _id: "$noticeId", count: { $sum: 1 } } },
	]).exec();
	return new Map(rows.map((row) => [row._id.toString(), row.count]));
}

export async function noticesAckedBy(userId: string, noticeIds: readonly string[]): Promise<Set<string>> {
	const ids = objectIds(noticeIds);
	if (ids.length === 0) return new Set();

	const rows = await NoticeAck.find({ userId, noticeId: { $in: ids } }, { noticeId: 1 })
		.lean<{ noticeId: Types.ObjectId }[]>()
		.exec();
	return new Set(rows.map((row) => row.noticeId.toString()));
}

/** Newest first. */
export async function noticeAckers(noticeId: string, limit: number): Promise<string[]> {
	if (!isValidObjectId(noticeId)) return [];
	const rows = await NoticeAck.find({ noticeId }, { userId: 1 })
		.sort({ at: -1, _id: -1 })
		.limit(limit)
		.lean<{ userId: string }[]>()
		.exec();
	return rows.map((row) => row.userId);
}

interface ReaderState {
	seenAt: Date | null;
	hintedAt: Date | null;
}

export async function readerState(userId: string): Promise<ReaderState> {
	const row = await NoticeReader.findOne({ userId }).lean<NoticeReaderRecord>().exec();
	return { seenAt: row?.seenAt ?? null, hintedAt: row?.hintedAt ?? null };
}

/** Everything published up to now counts as read, and the hint for it as given. */
export async function markNoticesSeen(userId: string, at: Date = new Date()): Promise<void> {
	await NoticeReader.updateOne(
		{ userId },
		{ $max: { seenAt: at, hintedAt: at, expiresAt: new Date(at.getTime() + READER_KEEP_MS) } },
		{ upsert: true },
	).exec();
}

/** `$max` throughout, so a slow write cannot move a time back past a newer one. */
export async function markNoticeHinted(userId: string, at: Date): Promise<void> {
	await NoticeReader.updateOne(
		{ userId },
		{ $max: { hintedAt: at, expiresAt: new Date(Date.now() + READER_KEEP_MS) } },
		{ upsert: true },
	).exec();
}

export function clearNoticeCache(): void {
	cache.clear();
}
