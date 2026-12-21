import { BotNotice, NoticeAck, NoticeReader } from "@database/models/notice.schema";
import {
	ackCounts,
	claimNoticeAck,
	clearNoticeCache,
	createNotice,
	deleteNotice,
	findNotice,
	listNotices,
	markNoticeHinted,
	markNoticesSeen,
	noticeAckers,
	noticesAckedBy,
	readerState,
	tidyNoticeAcks,
	updateNotice,
} from "@database/repositories/noticeRepository";
import { NOTICE_LIMITS, type NoticeInput } from "@testify/shared";
import { describeWithMongo } from "@tests/helpers/mongo";

const OWNER = "100000000000000001";
const READER = "100000000000000002";
const OTHER_READER = "100000000000000003";
const MUSIC_DOWN: NoticeInput = { title: "Music is down", body: "YouTube is refusing the bot.", tone: "problem" };
const HOUR_MS = 60 * 60 * 1000;
const fromNow = (ms: number): Date => new Date(Date.now() + ms);

describeWithMongo("the notice repository", () => {
	it("lists the newest first, and forgets its cached list on every write", async () => {
		await createNotice(MUSIC_DOWN, OWNER);
		expect((await listNotices()).map((notice) => notice.title)).toEqual(["Music is down"]);

		await new Promise((resolve) => setTimeout(resolve, 5));
		await createNotice({ ...MUSIC_DOWN, title: "Music is back", tone: "fixed" }, OWNER);

		expect((await listNotices()).map((notice) => notice.title)).toEqual(["Music is back", "Music is down"]);
	});

	/** Every one is drawn whole on one Discord panel, so a sixth would push it past Discord's text limit. */
	it("refuses a notification past the cap", async () => {
		for (let index = 0; index < NOTICE_LIMITS.maxActive; index += 1) {
			expect(await createNotice({ ...MUSIC_DOWN, title: `Notice ${String(index)}` }, OWNER)).not.toBeNull();
		}

		expect(await createNotice(MUSIC_DOWN, OWNER)).toBeNull();
	});

	/** Fixing a typo must not tell everybody again; asking to is a separate, deliberate choice. */
	it("keeps when it was published through an edit, unless everybody is to be told again", async () => {
		const posted = await createNotice(MUSIC_DOWN, OWNER);
		if (posted === null) throw new Error("not posted");

		await new Promise((resolve) => setTimeout(resolve, 5));
		const edited = await updateNotice(posted.id, { body: "SoundCloud still plays." });
		expect(edited).toMatchObject({ body: "SoundCloud still plays.", publishedAt: posted.publishedAt });

		const again = await updateNotice(posted.id, { notifyAgain: true });
		expect(again?.publishedAt).not.toBe(posted.publishedAt);
	});

	it("stores when it goes up and comes down, and moves or clears either", async () => {
		const startsAt = fromNow(2 * HOUR_MS).toISOString();
		const endsAt = fromNow(26 * HOUR_MS).toISOString();
		const posted = await createNotice({ ...MUSIC_DOWN, startsAt, endsAt }, OWNER);
		expect(posted).toMatchObject({ publishedAt: startsAt, endsAt });

		const moved = fromNow(3 * HOUR_MS).toISOString();
		expect(await updateNotice(posted?.id ?? "", { startsAt: moved, endsAt: null })).toMatchObject({
			publishedAt: moved,
			endsAt: null,
		});
	});

	/** The TTL sweeps a minute or so late, so a notification whose end has passed must stop counting at once. */
	it("leaves out one whose end has passed, and counts one waiting to go up against the cap", async () => {
		await BotNotice.create({
			...MUSIC_DOWN,
			title: "Ended",
			authorId: OWNER,
			publishedAt: fromNow(-HOUR_MS),
			endsAt: fromNow(-1),
		});
		await createNotice(MUSIC_DOWN, OWNER);
		expect((await listNotices()).map((notice) => notice.title)).toEqual(["Music is down"]);

		for (let index = 1; index < NOTICE_LIMITS.maxActive; index += 1) {
			const startsAt = fromNow(HOUR_MS).toISOString();
			expect(await createNotice({ ...MUSIC_DOWN, title: `Waiting ${String(index)}`, startsAt }, OWNER)).not.toBeNull();
		}
		expect(await createNotice(MUSIC_DOWN, OWNER)).toBeNull();
	});

	/** Written before notifications could end, a record has no end at all, and must read as staying up. */
	it("reads a record with no end as one that stays up", async () => {
		await BotNotice.collection.insertOne({
			...MUSIC_DOWN,
			authorId: OWNER,
			publishedAt: fromNow(-HOUR_MS),
			updatedAt: new Date(),
		});
		clearNoticeCache();

		expect(await listNotices()).toEqual([expect.objectContaining({ title: "Music is down", endsAt: null })]);
	});

	it("deletes a notification once its end passes, and never one with no end", async () => {
		await BotNotice.init();

		expect(await BotNotice.listIndexes()).toContainEqual(
			expect.objectContaining({ key: { endsAt: 1 }, expireAfterSeconds: 0 }),
		);
	});

	it("answers a missing or malformed id with nothing rather than an error", async () => {
		expect(await findNotice("not-an-id")).toBeNull();
		expect(await updateNotice("a".repeat(24), { title: "x" })).toBeNull();
		expect(await deleteNotice("a".repeat(24))).toBe(false);
	});

	it("removes a notification", async () => {
		const posted = await createNotice(MUSIC_DOWN, OWNER);
		expect(await deleteNotice(posted?.id ?? "")).toBe(true);
		expect(await listNotices()).toEqual([]);
	});

	/** `$max`, so a hint written late cannot move a reader's times back behind a newer one. */
	it("keeps the later of two times, and expires a reader who stops reading", async () => {
		expect(await readerState(READER)).toEqual({ seenAt: null, hintedAt: null });

		const later = new Date("2030-10-31T12:00:00.000Z");
		await markNoticesSeen(READER, later);
		await markNoticeHinted(READER, new Date("2030-10-30T12:00:00.000Z"));

		expect(await readerState(READER)).toEqual({ seenAt: later, hintedAt: later });
		const row = await NoticeReader.findOne({ userId: READER }).lean().exec();
		expect(row?.expiresAt.getTime()).toBe(later.getTime() + NOTICE_LIMITS.readerDays * 24 * 60 * 60 * 1000);
	});
});

describeWithMongo("a thumbs up on a notification", () => {
	async function posted(input: Partial<NoticeInput> = {}): Promise<string> {
		const notice = await createNotice({ ...MUSIC_DOWN, ...input }, OWNER);
		if (notice === null) throw new Error("not posted");
		return notice.id;
	}

	/** Claimed by the unique index in the write itself, so two presses at once cannot both count. */
	it("leaves one row when the same person claims twice at once", async () => {
		const id = await posted();

		const claims = await Promise.all([claimNoticeAck(id, READER), claimNoticeAck(id, READER)]);

		expect(claims.sort()).toEqual(["already", "claimed"]);
		expect(await NoticeAck.countDocuments({ noticeId: id, userId: READER })).toBe(1);
	});

	it("refuses one waiting to go up, one that has ended, one removed and an id that is not one", async () => {
		const waiting = await posted({ startsAt: fromNow(HOUR_MS).toISOString() });
		const ended = await BotNotice.create({
			...MUSIC_DOWN,
			authorId: OWNER,
			publishedAt: fromNow(-2 * HOUR_MS),
			endsAt: fromNow(-1),
		});
		const removed = await posted({ title: "Removed" });
		await deleteNotice(removed);

		const claims = await Promise.all(
			[waiting, ended._id.toString(), removed, "not-an-id"].map(async (id) => claimNoticeAck(id, READER)),
		);

		expect(claims).toEqual(["gone", "gone", "gone", "gone"]);
		expect(await NoticeAck.countDocuments()).toBe(0);
	});

	it("counts per notification, finds a reader's own, and lists givers newest first", async () => {
		const first = await posted();
		const second = await posted({ title: "Second" });
		await claimNoticeAck(first, READER);
		await claimNoticeAck(first, OTHER_READER, fromNow(HOUR_MS));
		await claimNoticeAck(second, OTHER_READER);

		const counts = await ackCounts([first, second, "a".repeat(24), "not-an-id"]);
		expect(Object.fromEntries(counts)).toEqual({ [first]: 2, [second]: 1 });
		expect(await noticesAckedBy(READER, [first, second])).toEqual(new Set([first]));
		expect(await noticesAckedBy(READER, [])).toEqual(new Set());
		expect(await noticeAckers(first, 5)).toEqual([OTHER_READER, READER]);
		expect(await noticeAckers(first, 1)).toEqual([OTHER_READER]);
	});

	it("goes when its notification is removed, and leaves another's alone", async () => {
		const kept = await posted();
		const removed = await posted({ title: "Removed" });
		await claimNoticeAck(kept, READER);
		await claimNoticeAck(removed, READER);

		await deleteNotice(removed);

		expect(await NoticeAck.countDocuments({ noticeId: removed })).toBe(0);
		expect(await NoticeAck.countDocuments({ noticeId: kept })).toBe(1);
	});

	/** The TTL takes a thumbs up when it takes the notification, so none outlives the one it was given to. */
	it("expires with its notification, and follows a change to when that comes down", async () => {
		await NoticeAck.init();
		expect(await NoticeAck.listIndexes()).toContainEqual(
			expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
		);

		const endsAt = fromNow(26 * HOUR_MS);
		const id = await posted({ endsAt: endsAt.toISOString() });
		await claimNoticeAck(id, READER);
		expect((await NoticeAck.findOne({ noticeId: id }).lean().exec())?.expiresAt).toEqual(endsAt);

		await updateNotice(id, { endsAt: null });
		expect((await NoticeAck.findOne({ noticeId: id }).lean().exec())?.expiresAt).toBeNull();

		const later = fromNow(48 * HOUR_MS);
		await updateNotice(id, { endsAt: later.toISOString() });
		expect((await NoticeAck.findOne({ noticeId: id }).lean().exec())?.expiresAt).toEqual(later);
	});

	/** A removal and its cleanup landing between the claim's check and its write must not leave the thumbs up behind. */
	it("drops a claim that a removal crossed", async () => {
		const id = await posted();
		const create = NoticeAck.create.bind(NoticeAck);
		jest.spyOn(NoticeAck, "create").mockImplementationOnce(async (...args: Parameters<typeof create>) => {
			await deleteNotice(id);
			return create(...args);
		});

		expect(await claimNoticeAck(id, READER)).toBe("gone");
		expect(await NoticeAck.countDocuments({ noticeId: id })).toBe(0);
	});

	/** A cleanup that failed, or edits that crossed a claim, leave one out of step with its notification for good. */
	it("sweeps away those whose notification has gone, and puts every other end right", async () => {
		const endsAt = fromNow(26 * HOUR_MS);
		const kept = await posted({ endsAt: endsAt.toISOString() });
		await claimNoticeAck(kept, READER);
		await NoticeAck.updateOne({ noticeId: kept }, { $set: { expiresAt: null } }).exec();
		const gone = "f".repeat(24);
		const before = new Date();
		await NoticeAck.create([
			{ noticeId: gone, userId: READER, at: fromNow(-HOUR_MS), expiresAt: null },
			{ noticeId: gone, userId: OTHER_READER, at: fromNow(HOUR_MS), expiresAt: null },
		]);

		await tidyNoticeAcks(before);

		const left = await NoticeAck.find({}, { noticeId: 1, userId: 1, expiresAt: 1, _id: 0 })
			.sort({ userId: 1 })
			.lean()
			.exec();
		expect(left.map((row) => [row.noticeId.toString(), row.userId, row.expiresAt])).toEqual([
			[kept, READER, endsAt],
			[gone, OTHER_READER, null],
		]);
	});
});
