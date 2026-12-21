import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { notices } from "@api/routes/notices";
import { ownerNotices } from "@api/routes/ownerNotices";
import { createApi } from "@api/server";
import { type Env } from "@config/env";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { findSession } from "@database/repositories/dashboardSessionRepository";
import {
	ackCounts,
	ackedBy,
	claimNoticeAck,
	createNotice,
	deleteNotice,
	findNotice,
	listNotices,
	markNoticesSeen,
	noticeAckers,
	readerState,
	updateNotice,
} from "@database/repositories/noticeRepository";
import { type Notice, type NoticeFeed, type OwnerNotice } from "@testify/shared";
import { answerLikeTheApp, API_ENV, ask, askRaw, SESSION_NAME, sessionOf } from "@tests/helpers/apiHarness";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/connection", () => ({ databaseConnected: jest.fn(() => true) }));
jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/dashboardSessionRepository", () => ({
	...jest.requireActual<object>("@database/repositories/dashboardSessionRepository"),
	findSession: jest.fn(),
	touchSession: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/repositories/noticeRepository", () => ({
	ackCounts: jest.fn(),
	ackedBy: jest.fn(),
	claimNoticeAck: jest.fn(),
	createNotice: jest.fn(),
	deleteNotice: jest.fn(),
	findNotice: jest.fn(),
	listNotices: jest.fn(),
	markNoticeHinted: jest.fn(),
	markNoticesSeen: jest.fn(),
	noticeAckers: jest.fn(),
	readerState: jest.fn(),
	updateNotice: jest.fn(),
}));

const OWNER = "100000000000000001";
const MEMBER = "100000000000000002";
const MUSIC: Notice = {
	id: "a".repeat(24),
	title: "Music is down",
	body: "YouTube is refusing the bot.",
	tone: "problem",
	publishedAt: "2026-10-31T10:00:00.000Z",
	endsAt: null,
	updatedAt: "2026-10-31T10:00:00.000Z",
};

const USERS = {
	cache: new Map([[MEMBER, { tag: "member" }]]),
	fetch: jest.fn(() => Promise.reject(new Error("Unknown User"))),
};

function app(userId: string | null): Hono<ApiBindings> {
	const instance = new Hono<ApiBindings>();
	instance.use("*", async (context, next) => {
		context.set("client", { isOwner: (id: string) => id === OWNER, users: USERS } as unknown as TestifyClient);
		context.set("env", {} as Env);
		context.set("oauth", null);
		if (userId !== null) context.set("session", { _id: "s", userId, username: "someone" } as never);
		await next();
	});
	instance.route("/notices", notices);
	instance.route("/owner/notices", ownerNotices);
	answerLikeTheApp(instance);
	return instance;
}

async function send(userId: string | null, method: string, path: string, body?: unknown): Promise<Response> {
	return await app(userId).request(path, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

const given = new Set<string>();

beforeEach(() => {
	given.clear();
	jest.mocked(claimNoticeAck).mockImplementation((noticeId, userId) => {
		if (noticeId !== MUSIC.id) return Promise.resolve("gone");
		if (given.has(userId)) return Promise.resolve("already");
		given.add(userId);
		return Promise.resolve("claimed");
	});
	jest.mocked(ackCounts).mockImplementation(() => Promise.resolve(new Map([[MUSIC.id, given.size]])));
	jest.mocked(ackedBy).mockImplementation((userId) => Promise.resolve(new Set(given.has(userId) ? [MUSIC.id] : [])));
	jest.mocked(noticeAckers).mockImplementation(() => Promise.resolve([...given]));
	jest.mocked(listNotices).mockResolvedValue([MUSIC]);
	jest.mocked(readerState).mockResolvedValue({ seenAt: null, hintedAt: null });
	jest.mocked(markNoticesSeen).mockResolvedValue();
	jest.mocked(findNotice).mockResolvedValue(MUSIC);
	jest
		.mocked(createNotice)
		.mockImplementation((input) => Promise.resolve({ ...MUSIC, ...input, endsAt: input.endsAt ?? null }));
	jest.mocked(updateNotice).mockResolvedValue(MUSIC);
	jest.mocked(deleteNotice).mockResolvedValue(true);
	jest.mocked(recordAudit).mockResolvedValue();
});

describe("a signed-in person's notifications", () => {
	it("are read for whoever is signed in, and marked read only when the page says so", async () => {
		const feed = (await (await send(MEMBER, "GET", "/notices")).json()) as NoticeFeed;
		expect(feed).toEqual({ notices: [{ ...MUSIC, ackCount: 0, acknowledged: false }], unread: 1 });
		expect(markNoticesSeen).not.toHaveBeenCalled();

		const read = (await (await send(MEMBER, "POST", "/notices/seen")).json()) as NoticeFeed;
		expect(read.unread).toBe(0);
		expect(markNoticesSeen).toHaveBeenCalledWith(MEMBER);
	});

	it("refuse somebody signed out", async () => {
		expect((await send(null, "GET", "/notices")).status).toBe(401);
		expect((await send(null, "POST", `/notices/${MUSIC.id}/ack`)).status).toBe(401);
		expect(claimNoticeAck).not.toHaveBeenCalled();
	});
});

describe("a signed-in person's thumbs up", () => {
	/** Once per person on either surface: asking again answers the same feed and counts nothing twice. */
	it("is given once for whoever is signed in, and asking again changes nothing", async () => {
		const first = await send(MEMBER, "POST", `/notices/${MUSIC.id}/ack`);
		const again = await send(MEMBER, "POST", `/notices/${MUSIC.id}/ack`);

		expect([first.status, again.status]).toEqual([200, 200]);
		const feed = (await again.json()) as NoticeFeed;
		expect(feed.notices).toEqual([{ ...MUSIC, ackCount: 1, acknowledged: true }]);
		expect(jest.mocked(claimNoticeAck).mock.calls.map(([id, userId]) => [id, userId])).toEqual([
			[MUSIC.id, MEMBER],
			[MUSIC.id, MEMBER],
		]);
		expect(markNoticesSeen).not.toHaveBeenCalled();
	});

	/** Another reader's thumbs up counts for them, and never shows as this reader's own. */
	it("counts somebody else's without calling it the reader's own", async () => {
		await send(OWNER, "POST", `/notices/${MUSIC.id}/ack`);

		const feed = (await (await send(MEMBER, "GET", "/notices")).json()) as NoticeFeed;
		expect(feed.notices).toEqual([{ ...MUSIC, ackCount: 1, acknowledged: false }]);
	});

	it("refuses an id that is not one before asking the database, and one that is not up as missing", async () => {
		const malformed = await send(MEMBER, "POST", "/notices/not-an-id/ack");
		expect(malformed.status).toBe(400);
		expect(claimNoticeAck).not.toHaveBeenCalled();

		const gone = await send(MEMBER, "POST", `/notices/${"b".repeat(24)}/ack`);
		expect(gone.status).toBe(404);
		expect(((await gone.json()) as { error: { code: string } }).error.code).toBe("notice_not_found");
	});

	/** Like marking them read, it is the reader's own, so it is not a change for anybody's audit log. */
	it("writes no audit record", async () => {
		await send(MEMBER, "POST", `/notices/${MUSIC.id}/ack`);

		expect(recordAudit).not.toHaveBeenCalled();
	});
});

describe("the thumbs up through the real app", () => {
	beforeEach(() => {
		jest
			.mocked(findSession)
			.mockImplementation((id: string) => Promise.resolve(id === MEMBER ? sessionOf(MEMBER) : null));
	});

	/** A write, so another site cannot make somebody's browser give a thumbs up for them. */
	it("refuses a press without the page's CSRF secret, and takes one with it", async () => {
		const api = createApi(createMockClient(), API_ENV);
		const path = `/api/notices/${MUSIC.id}/ack`;

		const forged = await api.request(path, {
			method: "POST",
			headers: { cookie: `${SESSION_NAME}=${MEMBER}`, "content-type": "application/json" },
			body: "{}",
		});
		expect(forged.status).toBe(403);
		expect(((await forged.json()) as { error: { code: string } }).error.code).toBe("csrf");
		expect(claimNoticeAck).not.toHaveBeenCalled();

		expect((await ask(api, MEMBER, "POST", path)).status).toBe(200);
		expect((await askRaw(api, null, "POST", path, "{}")).status).toBe(401);
		expect(claimNoticeAck).toHaveBeenCalledTimes(1);
	});
});

describe("the owner's notification routes", () => {
	/** `requireOwner` answers 404 so a manager learns nothing; `ownerGate.test.ts` walks the rest of the router. */
	it("refuse anybody but an owner as if they were not there", async () => {
		expect((await send(MEMBER, "POST", "/owner/notices", { title: "x", body: "y", tone: "info" })).status).toBe(404);
		expect(createNotice).not.toHaveBeenCalled();
	});

	it("post through the same schema as Discord, and record who did", async () => {
		const response = await send(OWNER, "POST", "/owner/notices", {
			title: "Music is down",
			body: "Soon.",
			tone: "problem",
		});

		expect(response.status).toBe(201);
		expect(createNotice).toHaveBeenCalledWith({ title: "Music is down", body: "Soon.", tone: "problem" }, OWNER);
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "notice.post", guildId: null }));
	});

	it("refuse a notification the schema would not store", async () => {
		const tooLong = { title: "x".repeat(101), body: "y", tone: "info" };

		expect((await send(OWNER, "POST", "/owner/notices", tooLong)).status).toBe(400);
		expect((await send(OWNER, "POST", "/owner/notices", { title: "x", body: "y", tone: "loud" })).status).toBe(400);
		expect((await send(OWNER, "PATCH", `/owner/notices/${MUSIC.id}`, {})).status).toBe(400);
		expect((await send(OWNER, "PATCH", "/owner/notices/not-an-id", { title: "x" })).status).toBe(400);
		expect(createNotice).not.toHaveBeenCalled();
		expect(updateNotice).not.toHaveBeenCalled();
	});

	/** The times are judged by the same rule as on Discord, so a hand-written request cannot schedule one in the past. */
	it("refuse a time the rule will not keep, in words", async () => {
		const past = new Date(Date.now() - 60_000).toISOString();

		const response = await send(OWNER, "POST", "/owner/notices", {
			title: "x",
			body: "y",
			tone: "info",
			startsAt: past,
		});

		expect(response.status).toBe(400);
		expect(((await response.json()) as { error: { message: string } }).error.message).toMatch(/already gone/);
		expect(createNotice).not.toHaveBeenCalled();
	});

	it("say so in words when the cap is reached", async () => {
		jest.mocked(createNotice).mockResolvedValue(null);

		const response = await send(OWNER, "POST", "/owner/notices", { title: "x", body: "y", tone: "info" });

		expect(response.status).toBe(400);
		expect(((await response.json()) as { error: { message: string } }).error.message).toMatch(/Remove one/);
	});

	/** Only the owners see who gave one, named from Discord's cache or by id when Discord does not know them. */
	it("list every one with who gave it a thumbs up", async () => {
		given.add(MEMBER);
		given.add("100000000000000009");

		const listed = (await (await send(OWNER, "GET", "/owner/notices")).json()) as OwnerNotice[];

		expect(listed).toEqual([
			{
				...MUSIC,
				ackCount: 2,
				ackedBy: [
					{ id: MEMBER, name: "member" },
					{ id: "100000000000000009", name: null },
				],
			},
		]);
		expect((await send(MEMBER, "GET", "/owner/notices")).status).toBe(404);
	});

	it("tell everybody again, and remove", async () => {
		expect((await send(OWNER, "PATCH", `/owner/notices/${MUSIC.id}`, { notifyAgain: true })).status).toBe(200);
		expect(updateNotice).toHaveBeenCalledWith(MUSIC.id, { notifyAgain: true });

		expect((await send(OWNER, "DELETE", `/owner/notices/${MUSIC.id}`)).status).toBe(204);
		expect(deleteNotice).toHaveBeenCalledWith(MUSIC.id);
	});
});
