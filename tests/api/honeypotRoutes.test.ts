import { Collection } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { honeypot } from "@api/routes/honeypot";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { applyHoneypot, readHoneypotOverview, repostHoneypotWarning } from "@lib/honeypot";
import { DEFAULT_HONEYPOT, type HoneypotOverview } from "@testify/shared";
import { answerLikeTheApp, withSession } from "@tests/helpers/apiHarness";

jest.mock("@lib/honeypot", () => ({
	applyHoneypot: jest.fn(),
	readHoneypotOverview: jest.fn(),
	repostHoneypotWarning: jest.fn(),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const TRAP = "400000000000000001";

const OFF: HoneypotOverview = {
	...DEFAULT_HONEYPOT,
	caught: 4,
	lastCaughtAt: null,
	canBan: true,
	canInvite: true,
	canPost: false,
	isOpen: false,
	warningPosted: false,
	usedBy: null,
	catchHasNoPost: false,
};

async function send(method: string, path = "", body?: unknown): Promise<Response> {
	const guild = { id: GUILD, name: "Test Server", channels: { cache: new Map([[TRAP, { name: "general" }]]) } };
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;
	const app = new Hono<ApiBindings>();
	withSession(app, client, { userId: OWNER, username: "someone" });
	app.route("/guilds/:guildId/honeypot", honeypot);
	answerLikeTheApp(app);

	return app.request(`/guilds/${GUILD}/honeypot${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(readHoneypotOverview).mockResolvedValue(OFF);
});

describe("the honeypot routes", () => {
	it("saves a change, and records what it replaced so it can be put back", async () => {
		jest.mocked(applyHoneypot).mockResolvedValue({ ...OFF, enabled: true, channelId: TRAP });

		const response = await send("PATCH", "", { enabled: true, channelId: TRAP });

		expect(response.status).toBe(200);
		expect(applyHoneypot).toHaveBeenCalledWith(expect.anything(), { enabled: true, channelId: TRAP }, OWNER);
		expect(recordAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "honeypot.update",
				summary: "Turned the honeypot on, Moved the trap channel",
				before: expect.not.objectContaining({ caught: 4 }),
			}),
		);
	});

	it("answers a refused channel with the reason, and records nothing", async () => {
		jest.mocked(applyHoneypot).mockRejectedValue(new UserFacingError("3 members posted there."));

		const response = await send("PATCH", "", { channelId: TRAP });

		expect(response.status).toBe(400);
		expect(JSON.stringify(await response.json())).toContain("3 members posted there");
		expect(recordAudit).not.toHaveBeenCalled();
	});

	it("posts the warning again and answers with the trap as it now is", async () => {
		jest.mocked(repostHoneypotWarning).mockResolvedValue({ ...OFF, warningPosted: true });

		const response = await send("POST", "/warning");

		expect(await response.json()).toMatchObject({ warningPosted: true });
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "honeypot.warning" }));
	});
});
