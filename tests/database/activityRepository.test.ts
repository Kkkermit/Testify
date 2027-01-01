import { mongo } from "mongoose";
import { ActivityLog, type ActivityRecord } from "@database/models/activityLog.schema";
import { DmLog } from "@database/models/moderation.schema";
import { activityPage, activitySummary, appendActivity } from "@database/repositories/activityRepository";
import {
	attachDirectMessagePost,
	dateUndatedDirectMessages,
	directMessagePage,
	findDirectMessage,
	findDirectMessageById,
	recordDirectMessage,
} from "@database/repositories/profileRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const KERMIT = "100000000000000001";
const SAM = "100000000000000003";
const GUILD = "900000000000000001";

function done(name: string, overrides: Partial<ActivityRecord> = {}): ActivityRecord {
	return {
		at: new Date(),
		kind: "command",
		developer: false,
		outcome: "ok",
		reason: null,
		actorId: KERMIT,
		actorTag: "kermit",
		guildId: GUILD,
		channelId: null,
		surface: "slash",
		name,
		options: [],
		summary: null,
		durationMs: 5,
		...overrides,
	};
}

describeWithMongo("the audit trail's store", () => {
	/** Each page ends where the next begins, so paging back through a busy day neither repeats nor skips an entry. */
	it("pages newest first, and the next page carries on where the last stopped", async () => {
		await appendActivity(["one", "two", "three", "four", "five"].map((name) => done(name)));

		const first = await activityPage({}, 2);
		const second = await activityPage({ before: first.nextBefore ?? undefined }, 2);
		const last = await activityPage({ before: second.nextBefore ?? undefined }, 2);

		expect([first, second, last].map((page) => page.entries.map((entry) => entry.name))).toEqual([
			["five", "four"],
			["three", "two"],
			["one"],
		]);
		expect(last.nextBefore).toBeNull();
	});

	/** A search is typed by an owner, but a pattern in it would still be run by the database. */
	it("searches names literally, so a bracket finds a bracket and ban finds softban", async () => {
		await appendActivity([done("ban"), done("softban"), done("kick"), done("roulette (bet)")]);

		const names = async (q: string) => (await activityPage({ q }, 10)).entries.map((entry) => entry.name).sort();

		expect(await names("ban")).toEqual(["ban", "softban"]);
		expect(await names("(bet")).toEqual(["roulette (bet)"]);
		expect(await names(".*")).toEqual([]);
	});

	/** Most rows worked, and a collection of them is kept for a month, so they carry no empty fields. */
	it("reads why as null for an entry that worked or is older than it, and stores nothing for either", async () => {
		await appendActivity([
			done("ping"),
			done("ban", { outcome: "refused", reason: "you_lack", detail: "Needs Ban Members." }),
			done("play", { outcome: "failed", reason: "unexpected", reference: "DXQV6Z" }),
		]);

		const kept = (await activityPage({}, 10)).entries.map(({ name, detail, reference }) => [name, detail, reference]);
		const worked = await ActivityLog.collection.findOne({ name: "ping" });

		expect(kept).toEqual([
			["play", null, "DXQV6Z"],
			["ban", "Needs Ban Members.", null],
			["ping", null, null],
		]);
		expect(Object.keys(worked ?? {}).filter((field) => field === "detail" || field === "reference")).toEqual([]);
	});

	it("narrows to one person, one server and owner-only commands", async () => {
		await appendActivity([
			done("ping"),
			done("ping", { actorId: SAM, actorTag: "sam" }),
			done("ping", { guildId: null }),
			done("eval", { developer: true, outcome: "refused", actorId: SAM }),
		]);

		expect((await activityPage({ user: SAM }, 10)).entries).toHaveLength(2);
		expect((await activityPage({ guild: GUILD }, 10)).entries).toHaveLength(3);
		expect((await activityPage({ developer: "true" }, 10)).entries.map((entry) => entry.actorId)).toEqual([SAM]);
	});

	it("counts the last day by kind and outcome, and leaves out anything older", async () => {
		const longAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1_000);
		await appendActivity([
			done("ping"),
			done("ping", { outcome: "failed" }),
			done("eval", { developer: true, outcome: "refused" }),
			done("casino · spin", { kind: "component", surface: "button" }),
			done("ping", { at: longAgo }),
		]);
		await recordDirectMessage({
			messageId: "700000000000000001",
			authorId: SAM,
			authorTag: "sam",
			content: "hi",
			attachmentUrls: [],
		});

		const summary = await activitySummary(new Date(Date.now() - 24 * 60 * 60 * 1_000));

		expect(summary).toEqual({
			total: 4,
			byKind: { command: 3, component: 1, dashboard: 0, console: 0 },
			failed: 1,
			refused: 1,
			developer: 1,
			directMessages: 1,
		});
	});
});

describeWithMongo("the direct messages kept for the console", () => {
	/** The DM log's buttons carry the post's id, and a record from before the console keyed itself by that post. */
	it("finds a message from its log post, kept either way", async () => {
		await recordDirectMessage({
			messageId: "700000000000000001",
			authorId: SAM,
			authorTag: "sam",
			content: "new",
			attachmentUrls: [],
		});
		await attachDirectMessagePost("700000000000000001", "800000000000000001");
		await DmLog.create({ messageId: "800000000000000002", authorId: SAM, content: "old" });

		expect((await findDirectMessage("800000000000000001"))?.content).toBe("new");
		expect((await findDirectMessage("800000000000000002"))?.content).toBe("old");
		expect(await findDirectMessage("800000000000000003")).toBeNull();
	});

	/** Discord can deliver one message twice; the second must not make a second row. */
	it("keeps one row for a message recorded twice", async () => {
		const message = {
			messageId: "700000000000000001",
			authorId: SAM,
			authorTag: "sam",
			content: "hi",
			attachmentUrls: [],
		};
		await recordDirectMessage(message);
		await recordDirectMessage(message);

		expect(await DmLog.countDocuments()).toBe(1);
	});

	it("pages one person's messages, newest first", async () => {
		for (const [index, author] of [KERMIT, SAM, SAM, SAM].entries()) {
			await recordDirectMessage({
				messageId: `70000000000000000${String(index)}`,
				authorId: author,
				authorTag: "sam",
				content: String(index),
				attachmentUrls: [],
			});
		}

		const first = await directMessagePage({ user: SAM }, 2);
		const second = await directMessagePage({ user: SAM, before: first.nextBefore ?? undefined }, 2);

		expect(first.messages.map((message) => message.content)).toEqual(["3", "2"]);
		expect(second.messages.map((message) => message.content)).toEqual(["1"]);
		expect(second.nextBefore).toBeNull();
	});

	/** The JavaScript bot wrote `timestamp` and `attachmentsData` and never `createdAt`, and the console's page threw. */
	it("reads a message the JavaScript bot kept like one kept now", async () => {
		const sent = new Date("2025-06-01T12:00:00.000Z");
		const { insertedId } = await DmLog.collection.insertOne({
			messageId: "800000000000000009",
			authorId: SAM,
			content: "from the old bot",
			timestamp: sent,
			hasAttachments: true,
			attachmentsData: [{ name: "cat.png" }],
		});

		const [message] = (await directMessagePage({}, 10)).messages;
		expect(message).toMatchObject({
			authorTag: null,
			content: "from the old bot",
			attachmentUrls: [],
			createdAt: sent,
		});
		expect((await findDirectMessage("800000000000000009"))?.createdAt).toEqual(sent);
		expect((await findDirectMessageById(insertedId.toHexString()))?.createdAt).toEqual(sent);
	});

	/** The 90-day expiry index reads only `createdAt`, so an old message without one was kept for ever. */
	it("dates each message kept without a createdAt once, from its timestamp or else its id", async () => {
		const sent = new Date("2025-06-01T12:00:00.000Z");
		await DmLog.collection.insertOne({ messageId: "800000000000000010", authorId: SAM, content: "a", timestamp: sent });
		const { insertedId } = await DmLog.collection.insertOne({ messageId: "800000000000000011", authorId: SAM });
		await recordDirectMessage({
			messageId: "700000000000000001",
			authorId: SAM,
			authorTag: "sam",
			content: "new",
			attachmentUrls: [],
		});
		const current = await DmLog.findOne({ messageId: "700000000000000001" }).lean().exec();

		expect(await dateUndatedDirectMessages()).toBe(2);
		expect(await dateUndatedDirectMessages()).toBe(0);

		const rows = await DmLog.collection.find({}, { projection: { messageId: 1, createdAt: 1 } }).toArray();
		const datedAt = (id: string): unknown => rows.find((row) => row.messageId === id)?.createdAt;
		expect(datedAt("800000000000000010")).toEqual(sent);
		expect(datedAt("800000000000000011")).toEqual(insertedId.getTimestamp());
		expect(datedAt("700000000000000001")).toEqual(current?.createdAt);
	});
});

/** The driver gives each entry its `_id` as it sends it, so a batch retried after it landed in part finds those there. */
describe("writing a batch again after it landed in part", () => {
	function refusedWith(codes: [number, ...number[]]): jest.SpyInstance {
		const error = new mongo.MongoBulkWriteError(
			{ message: "refused", code: codes[0], writeErrors: codes.map((code, index) => ({ code, index }) as never) },
			{} as never,
		);
		return jest.spyOn(ActivityLog.collection, "insertMany").mockRejectedValue(error);
	}

	it("counts entries already there as written, so the recorder does not retry them for ever", async () => {
		const sent = refusedWith([11_000, 11_000]);
		try {
			await expect(appendActivity([done("one"), done("two")])).resolves.toBeUndefined();
		} finally {
			sent.mockRestore();
		}
	});

	it("still fails a batch the database refused for any other reason", async () => {
		const sent = refusedWith([11_000, 121]);
		try {
			await expect(appendActivity([done("one"), done("two")])).rejects.toThrow("refused");
		} finally {
			sent.mockRestore();
		}
	});
});
