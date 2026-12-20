import { Collection } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { tickets } from "@api/routes/tickets";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import {
	countOpenTickets,
	deleteTicketSetup,
	getTicketSetup,
	saveTicketSetup,
} from "@database/repositories/ticketRepository";
import { closeTicketFrom } from "@lib/tickets/openTickets.util";
import { deleteTranscriptFor, lookUpTranscript } from "@lib/tickets/transcriptAccess.util";
import { type TicketSettings } from "@testify/shared";
import { answerLikeTheApp, withSession } from "@tests/helpers/apiHarness";

jest.mock("@database/repositories/ticketRepository", () => ({
	countOpenTickets: jest.fn(() => Promise.resolve(0)),
	deleteTicketSetup: jest.fn(() => Promise.resolve(true)),
	getTicketSetup: jest.fn(() => Promise.resolve(null)),
	saveTicketSetup: jest.fn(() => Promise.resolve({})),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@lib/tickets/openTickets.util", () => ({
	closeTicketFrom: jest.fn(() => Promise.resolve()),
	readOpenTickets: jest.fn(() => Promise.resolve({ tickets: [], canClose: true })),
}));
jest.mock("@lib/tickets/transcriptAccess.util", () => ({
	deleteTranscriptFor: jest.fn(() => Promise.resolve("deleted")),
	lookUpTranscript: jest.fn(() => Promise.resolve({ status: "missing" })),
	readTranscriptList: jest.fn(() => Promise.resolve({ transcripts: [], hidden: 0 })),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const PANEL = "400000000000000001";

const stored = jest.mocked(getTicketSetup);
const saved = jest.mocked(saveTicketSetup);
const removed = jest.mocked(deleteTicketSetup);
const audited = jest.mocked(recordAudit);

const send = jest.fn();

const COMPLETE = {
	panelChannelId: PANEL,
	categoryId: "400000000000000005",
	transcriptChannelId: "400000000000000002",
	staffRoleId: "300000000000000003",
};

function app(): Hono<ApiBindings> {
	const guild = {
		id: GUILD,
		name: "Test Server",
		members: { me: {} },
		roles: { everyone: { id: GUILD } },
		channels: { fetch: jest.fn().mockResolvedValue({ isSendable: () => true, send }) },
	};
	const client = {
		users: { fetch: jest.fn((id: string) => Promise.resolve({ id, username: "someone" })) },
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/tickets", tickets);
	answerLikeTheApp(instance);

	return instance;
}

async function request(method: string, body?: unknown): Promise<Response> {
	return app().request(`/guilds/${GUILD}/tickets`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	stored.mockResolvedValue(null);
	jest.mocked(countOpenTickets).mockResolvedValue(0);
	removed.mockResolvedValue(true);
	send.mockResolvedValue({ id: "500000000000000009" });
});

describe("GET /tickets", () => {
	/** No record at all is how the bot stores "off", and a 404 would make the form unbuildable. */
	it("answers with something a form can render when nothing is configured", async () => {
		const body = (await (await request("GET")).json()) as TicketSettings;

		expect(body).toMatchObject({ enabled: false, panelChannelId: null, posted: false });
	});
});

describe("PATCH /tickets", () => {
	it("refuses a half-configured setup rather than storing one", async () => {
		const response = await request("PATCH", { panelChannelId: PANEL });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	/** The message is public, so choosing a channel must not drop a panel into it. */
	it("does not post the panel just because a channel was chosen", async () => {
		await request("PATCH", COMPLETE);

		expect(send).not.toHaveBeenCalled();
	});

	it("refuses an id that is not a snowflake", async () => {
		const response = await request("PATCH", { ...COMPLETE, categoryId: "nope" });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	it("refuses HTML in the panel message", async () => {
		const response = await request("PATCH", { ...COMPLETE, description: "<script>x</script>" });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});
});

describe("DELETE /tickets", () => {
	/** Two tabs, both pressing Turn off: the second finds nothing, which is a 404 rather than a 500. */
	it("answers 404 when there was nothing to turn off", async () => {
		removed.mockResolvedValue(false);

		expect((await request("DELETE")).status).toBe(404);
		expect(audited).not.toHaveBeenCalled();
	});
});

describe("open tickets", () => {
	/** The transcript names whoever closed it, so that has to be the person signed in, not the bot. */
	it("closes one as the person signed in, and writes it down", async () => {
		const response = await app().request(`/guilds/${GUILD}/tickets/open/400000000000000001/close`, { method: "POST" });

		expect(response.status).toBe(200);
		expect(closeTicketFrom).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ id: GUILD }),
			"400000000000000001",
			{ id: OWNER, username: "someone" },
			undefined,
		);
		expect(audited).toHaveBeenCalledWith(expect.objectContaining({ action: "tickets.close" }));
	});

	it("refuses a channel id that is not one", async () => {
		expect((await app().request(`/guilds/${GUILD}/tickets/open/nope/close`, { method: "POST" })).status).toBe(400);
		expect(closeTicketFrom).not.toHaveBeenCalled();
	});
});

describe("closed tickets", () => {
	const TRANSCRIPT = "65f0a1b2c3d4e5f6a7b8c9d0";
	const at = (id: string) => `/guilds/${GUILD}/tickets/transcripts/${id}`;
	const record = { channelId: "400000000000000002", messageId: "500000000000000099" };

	it("refuses an id that is not one before looking anything up", async () => {
		expect((await app().request(at("$where"))).status).toBe(400);
		expect((await app().request(at("nope"), { method: "DELETE" })).status).toBe(400);
		expect(lookUpTranscript).not.toHaveBeenCalled();
		expect(deleteTranscriptFor).not.toHaveBeenCalled();
	});

	/** One in another server and one in a channel the reader cannot see answer alike, so neither says it exists. */
	it("answers 404 for one the reader cannot reach", async () => {
		const response = await app().request(at(TRANSCRIPT));

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: expect.objectContaining({ code: "transcript_not_found" }) });
	});

	it("says when the post has been deleted from Discord", async () => {
		jest.mocked(lookUpTranscript).mockResolvedValueOnce({
			status: "read",
			record,
			summary: {},
			read: { found: false, reason: "gone" },
			canDelete: true,
		} as never);

		const response = await app().request(at(TRANSCRIPT));

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: expect.objectContaining({ code: "transcript_gone" }) });
	});

	it("links the transcript to its post in Discord", async () => {
		jest.mocked(lookUpTranscript).mockResolvedValueOnce({
			status: "read",
			record,
			summary: {},
			read: { found: true, transcript: { messages: [] } },
			canDelete: false,
		} as never);

		const response = await app().request(at(TRANSCRIPT));

		expect(await response.json()).toEqual(
			expect.objectContaining({
				discordUrl: `https://discord.com/channels/${GUILD}/400000000000000002/500000000000000099`,
				canDelete: false,
			}),
		);
	});

	it("refuses to delete one without Manage Messages in its channel, and writes nothing down", async () => {
		jest.mocked(deleteTranscriptFor).mockResolvedValueOnce("refused");

		const response = await app().request(at(TRANSCRIPT), { method: "DELETE" });

		expect(response.status).toBe(403);
		expect(audited).not.toHaveBeenCalled();
	});

	it("writes a deletion down once it has happened", async () => {
		const response = await app().request(at(TRANSCRIPT), { method: "DELETE" });

		expect(response.status).toBe(200);
		expect(audited).toHaveBeenCalledWith(expect.objectContaining({ action: "tickets.transcriptDelete" }));
	});
});
