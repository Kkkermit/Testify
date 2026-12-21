import { toError, UserFacingError } from "@core/errors";
import { type Logger } from "@core/logger";
import {
	type AckClaim,
	ackCounts,
	claimNoticeAck,
	createNotice,
	deleteNotice,
	findNotice,
	listNotices,
	markNoticeHinted,
	markNoticesSeen,
	noticeAckers,
	noticesAckedBy,
	readerState,
	updateNotice,
} from "@database/repositories/noticeRepository";
import { problemText } from "@lib/format/problemText.util";
import { noticeBoard, type QuietPanel } from "@lib/notices/noticePanel.util";
import {
	type FeedNotice,
	isScheduled,
	liveNotices,
	type Notice,
	type NoticeAcks,
	type NoticeFeed,
	noticeInput,
	type NoticeInput,
	NOTICE_LIMITS,
	noticePatch,
	type NoticePatch,
	noticeTimingBlocked,
	type OwnerNotice,
	unreadNotices,
} from "@testify/shared";

/** The one path a notification is posted, changed or read, whether from Discord or from the dashboard. */

function parsed<T>(
	result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): T {
	if (result.success) return result.data;
	throw new UserFacingError(
		`That notification cannot be saved: ${result.error.issues[0]?.message ?? "it is not valid"}.`,
	);
}

function refuseTiming(timing: Parameters<typeof noticeTimingBlocked>[0], now: Date): void {
	const blocked = noticeTimingBlocked(timing, now);
	if (blocked !== null) throw new UserFacingError(problemText(blocked));
}

const dateOf = (iso: string | null | undefined): Date | null =>
	iso === null || iso === undefined ? null : new Date(iso);

export async function postNotice(input: NoticeInput, authorId: string, now = new Date()): Promise<Notice> {
	const valid = parsed(noticeInput.safeParse(input));
	refuseTiming(
		{
			startsAt: dateOf(valid.startsAt) ?? now,
			endsAt: dateOf(valid.endsAt),
			rescheduled: valid.startsAt !== undefined,
		},
		now,
	);

	const notice = await createNotice(valid, authorId);
	if (notice === null) {
		throw new UserFacingError(
			`There are already ${String(NOTICE_LIMITS.maxActive)} notifications up. Remove one before posting another.`,
		);
	}
	return notice;
}

export async function changeNotice(id: string, patch: NoticePatch, now = new Date()): Promise<Notice> {
	const valid = parsed(noticePatch.safeParse(patch));

	if (valid.startsAt !== undefined || valid.endsAt !== undefined) {
		const current = await readNotice(id);
		if (valid.startsAt !== undefined && !isScheduled(current, now)) {
			throw new UserFacingError("It is already up, so when it goes up cannot be moved. Remove it and post it again.");
		}
		refuseTiming(
			{
				startsAt: valid.notifyAgain === true ? now : (dateOf(valid.startsAt) ?? new Date(current.publishedAt)),
				endsAt: valid.endsAt === undefined ? dateOf(current.endsAt) : dateOf(valid.endsAt),
				rescheduled: valid.startsAt !== undefined && valid.notifyAgain !== true,
			},
			now,
		);
	}

	const notice = await updateNotice(id, valid);
	if (notice === null) throw new UserFacingError("That notification has already been removed.");
	return notice;
}

export async function removeNotice(id: string): Promise<void> {
	if (!(await deleteNotice(id))) throw new UserFacingError("That notification has already been removed.");
}

/** For the owners: newest first, the ones still waiting to go up included. */
export async function allNotices(now = new Date()): Promise<Notice[]> {
	return (await listNotices()).filter((notice) => notice.endsAt === null || Date.parse(notice.endsAt) > now.getTime());
}

export async function readNotice(id: string): Promise<Notice> {
	const notice = await findNotice(id);
	if (notice === null) throw new UserFacingError("That notification has already been removed.");
	return notice;
}

/** Writes about one person still on their way, so erasing them can wait for those to land first. */
const inFlight = new Map<string, Set<Promise<unknown>>>();

async function tracked<T>(userId: string, write: Promise<T>): Promise<T> {
	const writes = inFlight.get(userId) ?? new Set<Promise<unknown>>();
	inFlight.set(userId, writes.add(write));
	try {
		return await write;
	} finally {
		writes.delete(write);
		if (writes.size === 0 && inFlight.get(userId) === writes) inFlight.delete(userId);
	}
}

export async function noticeWritesSettled(userId: string): Promise<void> {
	await Promise.allSettled([...(inFlight.get(userId) ?? [])]);
}

/** `readerId` is null where the whole channel sees the result. */
async function withAcks(notices: readonly Notice[], readerId: string | null): Promise<FeedNotice[]> {
	const ids = notices.map((notice) => notice.id);
	const [counts, given] = await Promise.all([
		ackCounts(ids),
		readerId === null ? new Set<string>() : noticesAckedBy(readerId, ids),
	]);
	return notices.map((notice) => ({
		...notice,
		ackCount: counts.get(notice.id) ?? 0,
		acknowledged: given.has(notice.id),
	}));
}

/** What somebody has to read, and how much of it is new to them; reading it here marks it read when asked to. */
export async function readNoticeFeed(userId: string, options: { markRead?: boolean } = {}): Promise<NoticeFeed> {
	const [all, reader] = await Promise.all([listNotices(), readerState(userId)]);
	const notices = await withAcks(liveNotices(all, new Date()), userId);
	if (options.markRead === true) {
		await markNoticesRead(userId);
		return { notices, unread: 0 };
	}

	return { notices, unread: unreadNotices(notices, reader.seenAt?.toISOString() ?? null) };
}

/** An owner gets every one with the controls, anybody else only what is up. */
export async function noticeBoardFor(
	view: { ownerId: string | null; readerId: string | null },
	note?: string,
): Promise<QuietPanel> {
	const now = new Date();
	const notices = view.ownerId === null ? liveNotices(await listNotices(), now) : await allNotices(now);
	return noticeBoard(await withAcks(notices, view.readerId), view.ownerId, note, now);
}

export async function markNoticesRead(userId: string): Promise<void> {
	if (liveNotices(await listNotices(), new Date()).length > 0) await tracked(userId, markNoticesSeen(userId));
}

export async function acknowledgeNotice(noticeId: string, userId: string): Promise<AckClaim> {
	return tracked(userId, claimNoticeAck(noticeId, userId));
}

export interface UserNames {
	fetch(id: string): Promise<{ tag: string }>;
}

async function namedAcks(users: UserNames, noticeId: string, counted: number): Promise<NoticeAcks> {
	const ids = await noticeAckers(noticeId, NOTICE_LIMITS.ackNames);
	const ackedBy = await Promise.all(
		ids.map(async (id) => ({ id, name: (await users.fetch(id).catch(() => null))?.tag ?? null })),
	);
	// Read apart from the count, so a short list is the whole of it and a full one is never more than it.
	return { ackCount: ids.length < NOTICE_LIMITS.ackNames ? ids.length : Math.max(counted, ids.length), ackedBy };
}

export async function whoAcknowledged(users: UserNames, noticeId: string): Promise<NoticeAcks> {
	return namedAcks(users, noticeId, (await ackCounts([noticeId])).get(noticeId) ?? 0);
}

export async function ownerNoticeList(users: UserNames, now = new Date()): Promise<OwnerNotice[]> {
	const notices = await allNotices(now);
	const counts = await ackCounts(notices.map((notice) => notice.id));
	return Promise.all(
		notices.map(async (notice) => ({ ...notice, ...(await namedAcks(users, notice.id, counts.get(notice.id) ?? 0)) })),
	);
}

/** People already told about the newest notification, so the read after each of their commands is skipped. */
const told = new Map<string, number>();
const TOLD_MAX = 10_000;

/** Tells somebody who just ran a command how many notifications are new to them, once per notification. */
export async function mentionNewNotices(userId: string, tell: (unread: number) => Promise<unknown>): Promise<void> {
	const notices = liveNotices(await listNotices(), new Date());
	const newest = notices[0];
	if (newest === undefined) return;

	const latest = Date.parse(newest.publishedAt);
	if ((told.get(userId) ?? 0) >= latest) return;
	if (told.size >= TOLD_MAX) told.clear();
	told.set(userId, latest);

	try {
		const { seenAt, hintedAt } = await readerState(userId);
		if (Math.max(seenAt?.getTime() ?? 0, hintedAt?.getTime() ?? 0) >= latest) return;

		const unread = unreadNotices(notices, seenAt?.toISOString() ?? null);
		if (unread === 0) return;

		await tell(unread);
	} catch (error) {
		told.delete(userId);
		throw error;
	}
	await tracked(userId, markNoticeHinted(userId, new Date(latest)));
}

/** Run after a command has answered, never awaited by it; a hint that cannot be given waits for the next command. */
export function mentionNoticesAfterCommand(
	userId: string,
	logger: Logger,
	tell: (unread: number) => Promise<unknown>,
): void {
	void mentionNewNotices(userId, tell).catch((error: unknown) => {
		logger.debug({ err: toError(error), userId }, "[NOTICES] Could not mention new notifications after a command.");
	});
}

export function forgetNoticeHint(userId: string): void {
	told.delete(userId);
}

export function clearNoticeHints(): void {
	told.clear();
}
