import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { requireReach } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { auditLog, auditTestLimiter } from "@api/routes/auditLog";
import { type TestifyClient } from "@core/client";
import { type AuditLogSettings } from "@database/models/auditLog.schema";
import { changeAuditLog, getAuditLogConfig, setAuditLogConfig } from "@database/repositories/auditLogRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { AUDIT_EVENTS, type AuditLogConfigResponse, type AuditLogTestResult } from "@testify/shared";
import { answerLikeTheApp, withSession } from "@tests/helpers/apiHarness";
import { createMockChannel } from "@tests/helpers/mocks";

jest.mock("@database/repositories/auditLogRepository", () => ({
	changeAuditLog: jest.fn(() => Promise.resolve(true)),
	disableAuditLog: jest.fn(() => Promise.resolve(true)),
	getAuditLogConfig: jest.fn(() => Promise.resolve(null)),
	setAuditLogConfig: jest.fn(() => Promise.resolve({})),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const MANAGER = "100000000000000002";
const CHANNEL = "400000000000000001";
const READ_ONLY = "400000000000000002";
const HIDDEN = "400000000000000003";
const DELETED = "400000000000000009";

const stored = jest.mocked(getAuditLogConfig);
const saved = jest.mocked(setAuditLogConfig);
const changed = jest.mocked(changeAuditLog);
const audited = jest.mocked(recordAudit);
const sent = jest.fn((_channelId: string) => Promise.resolve({}));

/** The bot can post everywhere; the manager posts only in #log, reads #logs and cannot see #secret. */
function fakeGuild(): unknown {
	const channels = new Collection(
		Object.entries({ [CHANNEL]: "log", [READ_ONLY]: "logs", [HIDDEN]: "secret" }).map(([id, name]) => [
			id,
			createMockChannel({ id, name, send: () => sent(id) } as never),
		]),
	);
	const manager = {
		id: MANAGER,
		permissions: new PermissionsBitField(PermissionFlagsBits.ManageGuild),
		permissionsIn: ({ id }: { id: string }) => ({
			has: (flag: bigint) => id === CHANNEL || (id === READ_ONLY && flag === PermissionFlagsBits.ViewChannel),
		}),
	};
	return {
		id: GUILD,
		name: "Test Server",
		channels: { cache: channels, fetch: (id: string) => Promise.resolve(channels.get(id) ?? null) },
		members: {
			me: { permissions: new PermissionsBitField(PermissionsBitField.All) },
			fetch: () => Promise.resolve(manager),
		},
	};
}

function app(who: string): Hono<ApiBindings> {
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, fakeGuild()]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn(), warn: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: who, username: "someone" });
	instance.use("/guilds/:guildId/*", requireGuild, requireReach);
	instance.route("/guilds/:guildId/audit-log", auditLog);
	answerLikeTheApp(instance);

	return instance;
}

async function send(method: string, body?: unknown, { path = "", who = OWNER } = {}): Promise<Response> {
	return app(who).request(`/guilds/${GUILD}/audit-log${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

async function bodyOf<T = AuditLogConfigResponse>(response: Response): Promise<T> {
	return (await response.json()) as T;
}

async function messageOf(response: Response): Promise<string> {
	return (await bodyOf<{ error: { message: string } }>(response)).error.message;
}

function configured({ enabledLogs = ["all"], channelId = CHANNEL, routes = [] }: Partial<AuditLogSettings> = {}): void {
	stored.mockResolvedValue({ guildId: GUILD, channelId, enabledLogs, routes } as never);
}

beforeEach(() => {
	jest.clearAllMocks();
	stored.mockResolvedValue(null);
	auditTestLimiter.sweep(Number.POSITIVE_INFINITY);
});

describe("reading the configuration", () => {
	/** The bot stores "off" as no record at all, so a form still needs something to render. */
	it("gives an unconfigured guild something to render rather than a 404", async () => {
		const config = await bodyOf(await send("GET"));

		expect(config.enabled).toBe(false);
		expect(config.channelId).toBeNull();
		expect(config.events).toHaveLength(AUDIT_EVENTS.length);
	});

	/** `all` is a shorthand for every event; a checklist has to tick them individually. */
	it("expands the all shorthand into every event", async () => {
		configured();

		const config = await bodyOf(await send("GET"));

		expect(config).toMatchObject({ enabled: true, channelId: CHANNEL, all: true, problems: [] });
		expect(config.events).toEqual([...AUDIT_EVENTS]);
	});

	it("drops an event the bot no longer has", async () => {
		configured({ enabledLogs: ["banAdd", "somethingRemoved"] });

		expect((await bodyOf(await send("GET"))).events).toEqual(["banAdd"]);
	});

	it("reports a channel that has been deleted", async () => {
		configured({ routes: [{ scope: "Members", channelId: DELETED }] });

		expect((await bodyOf(await send("GET"))).problems).toEqual([{ channelId: DELETED, gone: true, missing: [] }]);
	});
});

describe("saving the configuration", () => {
	it("turns on with every event unless some are chosen, and refuses without a channel", async () => {
		await send("PATCH", { enabled: true, channelId: CHANNEL });
		expect(saved).toHaveBeenLastCalledWith(GUILD, CHANNEL, ["all"], []);

		await send("PATCH", { enabled: true, channelId: CHANNEL, events: ["banAdd"] });
		expect(saved).toHaveBeenLastCalledWith(GUILD, CHANNEL, ["banAdd"], []);

		expect((await send("PATCH", { enabled: true })).status).toBe(400);
		expect(saved).toHaveBeenCalledTimes(2);
	});

	/** Storing every name would freeze the guild at today's list; `all` keeps it opted in to later ones. */
	it("collapses a full selection back to the all shorthand, and an event named twice to one", async () => {
		configured({ enabledLogs: ["banAdd"] });

		await send("PATCH", { events: [...AUDIT_EVENTS] });
		expect(changed).toHaveBeenLastCalledWith(GUILD, expect.objectContaining({ enabledLogs: ["all"] }));

		await send("PATCH", { events: ["banAdd", "banAdd"] });
		expect(changed).toHaveBeenLastCalledWith(GUILD, expect.objectContaining({ enabledLogs: ["banAdd"] }));
	});

	it("refuses a change to a log that was turned off since, in words", async () => {
		const response = await send("PATCH", { events: ["banAdd"] });

		expect(response.status).toBe(400);
		expect(await messageOf(response)).toContain("turned off since");

		configured();
		changed.mockResolvedValueOnce(false);
		expect(await messageOf(await send("PATCH", { events: ["banAdd"] }))).toContain("turned off since");
	});

	it("rejects an event the bot cannot log and a channel that is not a snowflake", async () => {
		configured();

		expect((await send("PATCH", { events: ["dropDatabase"] })).status).toBe(400);
		expect((await send("PATCH", { channelId: "../../etc/passwd" })).status).toBe(400);
		expect(changed).not.toHaveBeenCalled();
	});

	/** Sending every saved channel back refused the whole save when one of them was out of the manager's own reach. */
	it("lets a manager who can only read the log's channel change its events, and not point a group at it", async () => {
		configured({ channelId: READ_ONLY, routes: [{ scope: "Roles", channelId: DELETED }] });

		expect((await send("PATCH", { events: ["banAdd"] }, { who: MANAGER })).status).toBe(200);
		expect(changed).toHaveBeenCalledTimes(1);

		const toReadOnly = await send("PATCH", { routes: [{ scope: "Members", channelId: READ_ONLY }] }, { who: MANAGER });
		expect(toReadOnly.status).toBe(403);
		expect(await messageOf(toReadOnly)).toContain("#logs");

		const toHidden = await send("PATCH", { routes: [{ scope: "Members", channelId: HIDDEN }] }, { who: MANAGER });
		expect(toHidden.status).toBe(403);
		expect(await messageOf(toHidden)).not.toContain("secret");
		expect(changed).toHaveBeenCalledTimes(1);
	});

	/** Every mutation is recorded, and the summary is what the overview's recent-changes card reads. */
	it("writes an audit record saying what changed", async () => {
		configured();
		stored.mockResolvedValueOnce({ guildId: GUILD, channelId: CHANNEL, enabledLogs: ["all"], routes: [] } as never);
		stored.mockResolvedValue(null);

		await send("PATCH", { enabled: false });

		expect(audited).toHaveBeenCalledWith(
			expect.objectContaining({ action: "audit-log.update", summary: "Turned audit logging off" }),
		);
	});
});

describe("sending a test", () => {
	const test = (who = OWNER): Promise<Response> => send("POST", undefined, { path: "/test", who });

	it("posts in every channel in use and says of each whether it arrived", async () => {
		configured({
			routes: [
				{ scope: "Members", channelId: READ_ONLY },
				{ scope: "Roles", channelId: DELETED },
			],
		});

		const { results } = await bodyOf<AuditLogTestResult>(await test());

		expect(sent.mock.calls.flat().toSorted()).toEqual([CHANNEL, READ_ONLY]);
		expect(results).toHaveLength(3);
		expect(results.filter(({ delivered }) => !delivered)).toEqual([
			{ channelId: DELETED, delivered: false, reason: null },
		]);
		expect(audited).toHaveBeenCalledWith(expect.objectContaining({ action: "audit-log.test" }));
	});

	it("is refused while the log is off, and when one person asks too often", async () => {
		expect((await test()).status).toBe(400);

		configured();
		await test();
		await test();
		expect((await test()).status).toBe(429);
		expect((await test(MANAGER)).status).toBe(200);
	});
});
