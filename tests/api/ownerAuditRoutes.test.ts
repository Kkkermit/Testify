import { Collection } from "discord.js";
import { Hono } from "hono";
import { Types } from "mongoose";
import { type ApiBindings } from "@api/context";
import { owner } from "@api/routes/owner";
import { type TestifyClient } from "@core/client";
import { activityPage, activitySummary } from "@database/repositories/activityRepository";
import { getActivitySettings, saveActivitySettings } from "@database/repositories/botSettingsRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { directMessagePage, findDirectMessageById } from "@database/repositories/profileRepository";
import { replyToDirectMessage } from "@lib/bot";
import { ACTIVITY_DEFAULTS, type ActivityPage, type DirectMessagePage } from "@testify/shared";
import { answerLikeTheApp, withSession } from "@tests/helpers/apiHarness";

jest.mock("@database/repositories/activityRepository", () => ({
	activityPage: jest.fn(),
	activitySummary: jest.fn(),
	appendActivity: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/botSettingsRepository", () => ({
	getActivitySettings: jest.fn(),
	saveActivitySettings: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/profileRepository", () => ({
	directMessagePage: jest.fn(),
	findDirectMessageById: jest.fn(),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@lib/bot", () => ({ ...jest.requireActual<object>("@lib/bot"), replyToDirectMessage: jest.fn() }));

const OWNER = "100000000000000001";
const MANAGER = "100000000000000002";
const GUILD = "900000000000000001";
const SENDER = "300000000000000003";

function appAs(userId = OWNER): Hono<ApiBindings> {
	const client = {
		guilds: { cache: new Collection([[GUILD, { id: GUILD, name: "Pixel Harbour" }]]) },
		users: { cache: new Collection() },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn(), debug: jest.fn(), warn: jest.fn(), info: jest.fn() },
	} as unknown as TestifyClient;

	const app = new Hono<ApiBindings>();
	withSession(app, client, { userId, username: "owner" });
	app.route("/owner", owner);
	answerLikeTheApp(app);
	return app;
}

const stored = {
	_id: new Types.ObjectId(),
	at: new Date("2026-12-17T03:00:00.000Z"),
	kind: "command" as const,
	developer: true,
	outcome: "refused" as const,
	reason: "owner_only",
	actorId: "400000000000000004",
	actorTag: "curious",
	guildId: GUILD,
	channelId: "500000000000000005",
	surface: "slash" as const,
	name: "eval",
	options: [{ name: "code", value: "process.exit()" }],
	summary: null,
	durationMs: null,
	detail: null,
	reference: null,
};

const json = { "Content-Type": "application/json" };

beforeEach(() => {
	jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS });
	jest.mocked(activityPage).mockResolvedValue({ entries: [stored], nextBefore: null });
	jest.mocked(directMessagePage).mockResolvedValue({ messages: [], nextBefore: null });
	jest.mocked(recordAudit).mockClear();
});

describe("the audit trail's routes", () => {
	/** It shows what everybody did and what they sent, so a manager must not even learn it is here. */
	it("are a 404 for anybody who is not an owner", async () => {
		for (const path of ["/owner/audit/activity", "/owner/audit/direct-messages", "/owner/audit/summary"]) {
			expect((await appAs(MANAGER).request(path)).status).toBe(404);
		}
	});

	it("hand the filters to the read, and name each server from the bot's cache", async () => {
		const response = await appAs().request(
			`/owner/audit/activity?kind=command&outcome=refused&developer=true&user=${stored.actorId}&q=ev`,
		);
		const page = (await response.json()) as ActivityPage;

		expect(activityPage).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "command",
				outcome: "refused",
				developer: "true",
				user: stored.actorId,
				q: "ev",
			}),
			expect.any(Number),
		);
		expect(page.entries[0]).toMatchObject({
			name: "eval",
			developer: true,
			guild: { id: GUILD, name: "Pixel Harbour" },
			options: [{ name: "code", value: "process.exit()" }],
		});
	});

	it("refuse a filter that is not one, rather than reading everything", async () => {
		for (const query of ["kind=everything", "user=me", "before=1", "outcome=ok%27"]) {
			expect((await appAs().request(`/owner/audit/activity?${query}`)).status).toBe(400);
		}
		expect(activityPage).not.toHaveBeenCalled();
	});

	it("say how many things happened in the last day", async () => {
		jest.mocked(activitySummary).mockResolvedValue({
			total: 3,
			byKind: { command: 2, component: 1, dashboard: 0, console: 0 },
			failed: 1,
			refused: 1,
			developer: 1,
			directMessages: 4,
		});

		const summary = (await (await appAs().request("/owner/audit/summary")).json()) as { total: number };

		expect(summary).toMatchObject({ total: 3, directMessages: 4 });
	});

	it("say whether direct messages are being kept beside the ones that are", async () => {
		jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS, directMessages: false });

		const page = (await (await appAs().request("/owner/audit/direct-messages")).json()) as DirectMessagePage;

		expect(page).toMatchObject({ recording: false, messages: [] });
	});
});

describe("replying to a direct message from the console", () => {
	const id = new Types.ObjectId().toHexString();
	const message = {
		_id: new Types.ObjectId(id),
		authorId: SENDER,
		authorTag: "someone",
		content: "hi",
		attachmentUrls: [],
		createdAt: new Date(),
	};

	function reply(content: string, to = id): Promise<Response> {
		return Promise.resolve(
			appAs().request(`/owner/audit/direct-messages/${to}/reply`, {
				method: "POST",
				headers: json,
				body: JSON.stringify({ content }),
			}),
		);
	}

	it("sends it as the bot, and records who was answered without the words", async () => {
		jest.mocked(findDirectMessageById).mockResolvedValue(message);
		jest.mocked(replyToDirectMessage).mockResolvedValue(true);

		expect((await reply("Thanks, sorted.")).status).toBe(204);
		expect(replyToDirectMessage).toHaveBeenCalledWith(expect.anything(), SENDER, "Thanks, sorted.");
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "dm.reply" }));
		expect(JSON.stringify(jest.mocked(recordAudit).mock.calls)).not.toContain("Thanks, sorted.");
	});

	it("says so when they do not accept direct messages from the bot", async () => {
		jest.mocked(findDirectMessageById).mockResolvedValue(message);
		jest.mocked(replyToDirectMessage).mockResolvedValue(false);

		const response = await reply("hello");

		expect(response.status).toBe(409);
		expect(recordAudit).not.toHaveBeenCalled();
	});

	it("refuses an empty reply, and one to a message no longer kept", async () => {
		expect((await reply("   ")).status).toBe(400);

		jest.mocked(findDirectMessageById).mockResolvedValue(null);
		expect((await reply("hello")).status).toBe(404);
	});
});

describe("the audit trail's switches", () => {
	function patch(body: unknown): Promise<Response> {
		return Promise.resolve(
			appAs().request("/owner/audit/settings", { method: "PATCH", headers: json, body: JSON.stringify(body) }),
		);
	}

	it("change only the switches named, and record who changed them", async () => {
		expect((await patch({ components: false })).status).toBe(200);

		expect(saveActivitySettings).toHaveBeenCalledWith({ components: false }, OWNER);
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "audit.settings", guildId: null }));
	});

	it("refuse a change of nothing, or of a switch that does not exist", async () => {
		expect((await patch({})).status).toBe(400);
		expect((await patch({ everything: false })).status).toBe(400);
	});
});
