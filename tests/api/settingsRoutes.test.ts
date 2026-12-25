import { Collection, DiscordAPIError } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { settings } from "@api/routes/settings";
import { type TestifyClient } from "@core/client";
import { getAntiLink, setAntiLink } from "@database/repositories/antiLinkRepository";
import { getAutoRoles, setAutoRoles } from "@database/repositories/autoRoleRepository";
import { disableCounting, getCounting, resetCount, setCounting } from "@database/repositories/countingRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { getPrefixConfig, setPrefix } from "@database/repositories/prefixRepository";
import { getVoiceCounter, setVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { type ServerSettings } from "@testify/shared";
import { answerLikeTheApp, withSession } from "@tests/helpers/apiHarness";
import { BOT_ABOVE_ROLES, grantableRoles } from "@tests/helpers/mocks";

jest.mock("@database/repositories/prefixRepository", () => ({
	getPrefixConfig: jest.fn(() => Promise.resolve({ prefix: "t?", isEnabled: true })),
	setPrefix: jest.fn(() => Promise.resolve("!")),
	setPrefixEnabled: jest.fn(() => Promise.resolve({ prefix: "t?", isEnabled: false })),
}));
jest.mock("@database/repositories/antiLinkRepository", () => ({
	getAntiLink: jest.fn(() => Promise.resolve(null)),
	setAntiLink: jest.fn(() => Promise.resolve({})),
	disableAntiLink: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@database/repositories/autoRoleRepository", () => ({
	getAutoRoles: jest.fn(() => Promise.resolve(null)),
	setAutoRoles: jest.fn(() => Promise.resolve({})),
}));
jest.mock("@database/repositories/countingRepository", () => ({
	getCounting: jest.fn(() => Promise.resolve(null)),
	setCounting: jest.fn(() => Promise.resolve({})),
	disableCounting: jest.fn(() => Promise.resolve(true)),
	resetCount: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/voiceCounterRepository", () => ({
	getVoiceCounter: jest.fn(() => Promise.resolve(null)),
	setVoiceCounter: jest.fn(() => Promise.resolve({})),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const CHANNEL = "400000000000000001";
const ROLE = "300000000000000001";

const setNickname = jest.fn((nickname: string | null) => Promise.resolve({ nickname }));

function app(canRename = true): Hono<ApiBindings> {
	const guild = {
		id: GUILD,
		name: "Test Server",
		roles: { cache: grantableRoles() },
		channels: { cache: new Collection([[CHANNEL, { isVoiceBased: () => true }]]) },
		members: { me: { ...BOT_ABOVE_ROLES, nickname: "Testy", permissions: { has: () => canRename }, setNickname } },
	};
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/settings", settings);
	answerLikeTheApp(instance);

	return instance;
}

async function send(method: string, path = "", body?: unknown): Promise<Response> {
	return app().request(`/guilds/${GUILD}/settings${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

async function read(): Promise<ServerSettings> {
	return (await (await send("GET")).json()) as ServerSettings;
}

beforeEach(() => {
	jest.clearAllMocks();
	setNickname.mockClear();
	jest.mocked(getPrefixConfig).mockResolvedValue({ prefix: "t?", isEnabled: true });
	jest.mocked(getAntiLink).mockResolvedValue(null);
	jest.mocked(getAutoRoles).mockResolvedValue(null);
	jest.mocked(getCounting).mockResolvedValue(null);
	jest.mocked(getVoiceCounter).mockResolvedValue(null);
});

describe("reading the settings", () => {
	/** A guild that has configured nothing still has to render a form, so every section has a default. */
	it("gives an untouched guild defaults rather than nulls", async () => {
		const config = await read();

		expect(config.prefix).toEqual({ prefix: "t?", enabled: true });
		expect(config.antiLink.enabled).toBe(false);
		expect(config.autoRoles.roleIds).toEqual([]);
		expect(config.counting.enabled).toBe(false);
		expect(config.voiceStats).toEqual({ memberChannelId: null, botChannelId: null });
	});

	/** A flag name stored before the list settled would render as a `<select>` value with no option. */
	it("normalises a bypass permission the form has no option for", async () => {
		jest.mocked(getAntiLink).mockResolvedValue({ guildId: GUILD, bypassPermission: "KickMembers" } as never);

		expect((await read()).antiLink.bypassPermission).toBe("ManageMessages");
	});
});

describe("the prefix", () => {
	/** A prefix with a space in it can never be typed; one of pure whitespace matches every message. */
	it("refuses a prefix nobody could use", async () => {
		for (const prefix of ["", "   ", "a b", "waytoolongprefix"]) {
			expect((await send("PATCH", "/prefix", { prefix })).status).toBe(400);
		}

		expect(setPrefix).not.toHaveBeenCalled();
	});

	it("trims the surrounding space rather than refusing it", async () => {
		await send("PATCH", "/prefix", { prefix: " ! " });

		expect(setPrefix).toHaveBeenCalledWith(GUILD, "!");
	});

	it("rejects a body that changes nothing", async () => {
		expect((await send("PATCH", "/prefix", {})).status).toBe(400);
	});
});

describe("link filtering", () => {
	/** Turning it on with no permission chosen has to land on the default rather than an empty string. */
	it("turns on with the default bypass when none is given", async () => {
		await send("PATCH", "/anti-link", { enabled: true });

		expect(setAntiLink).toHaveBeenCalledWith(GUILD, "ManageMessages");
	});

	it("does not start removing links because somebody only chose who may post them", async () => {
		expect((await send("PATCH", "/anti-link", { bypassPermission: "Administrator" })).status).toBe(400);
		expect(setAntiLink).not.toHaveBeenCalled();
	});

	it("rejects a permission that is not one of the four", async () => {
		expect((await send("PATCH", "/anti-link", { bypassPermission: "BanMembers" })).status).toBe(400);
	});
});

describe("roles on join", () => {
	/** The control is a checklist whose value is the list, so one request replaces the whole thing. */
	it("replaces the list rather than adding to it", async () => {
		await send("PUT", "/auto-roles", { roleIds: [ROLE] });

		expect(setAutoRoles).toHaveBeenCalledWith(GUILD, [ROLE]);
	});

	it("rejects more roles than the bot will hand out", async () => {
		const tooMany = Array.from({ length: 11 }, (_, index) => `30000000000000000${String(index)}`);

		expect((await send("PUT", "/auto-roles", { roleIds: tooMany })).status).toBe(400);
	});

	it("rejects an id that is not a snowflake", async () => {
		expect((await send("PUT", "/auto-roles", { roleIds: ["../../etc/passwd"] })).status).toBe(400);
	});
});

describe("counting", () => {
	it("deletes the record when it is turned off", async () => {
		await send("PATCH", "/counting", { enabled: false });

		expect(disableCounting).toHaveBeenCalledWith(GUILD);
		expect(setCounting).not.toHaveBeenCalled();
	});

	/** The stored record requires a channel, and counting with nowhere to count is not a configuration. */
	it("refuses to turn counting on before a channel is chosen", async () => {
		expect((await send("PATCH", "/counting", { enabled: true })).status).toBe(400);
		expect(setCounting).not.toHaveBeenCalled();
	});

	it("resets the count without changing anything else", async () => {
		jest
			.mocked(getCounting)
			.mockResolvedValue({ guildId: GUILD, channelId: CHANNEL, count: 41, maxCount: 100 } as never);

		await send("PATCH", "/counting", { reset: true });

		expect(resetCount).toHaveBeenCalledWith(GUILD);
	});

	it("rejects a target that is not a whole number in range", async () => {
		for (const maxCount of [0, -1, 1.5, 2_000_000]) {
			expect((await send("PATCH", "/counting", { maxCount })).status).toBe(400);
		}
	});
});

describe("the voice stat channels", () => {
	/** Null is a real value here — it is how a channel stops being renamed. */
	it("accepts null to stop showing one", async () => {
		await send("PATCH", "/voice-stats", { botChannelId: null });

		expect(setVoiceCounter).toHaveBeenCalledWith(GUILD, { botChannelId: null });
	});

	/** One channel showing both was renamed twice at every join and kept only the last. */
	it("refuses the channel that already shows the other count", async () => {
		jest.mocked(getVoiceCounter).mockResolvedValue({ memberChannelId: CHANNEL, botChannelId: null } as never);
		jest.mocked(setVoiceCounter).mockClear();

		expect((await send("PATCH", "/voice-stats", { botChannelId: CHANNEL })).status).toBe(400);
		expect(setVoiceCounter).not.toHaveBeenCalled();
	});
});

describe("every write", () => {
	it("answers with the whole settings document", async () => {
		const body = (await (await send("PATCH", "/prefix", { prefix: "!" })).json()) as ServerSettings;

		expect(Object.keys(body).toSorted()).toEqual(["antiLink", "autoRoles", "counting", "prefix", "voiceStats"]);
	});

	it("writes an audit record naming what changed", async () => {
		await send("PATCH", "/prefix", { enabled: false });

		expect(recordAudit).toHaveBeenCalledWith(
			expect.objectContaining({ action: "settings.prefix", summary: "Turned prefix commands off" }),
		);
	});
});

describe("the bot's nickname in this server", () => {
	/** Null and empty both mean "go back to the bot's own name", and only null does that at Discord. */
	it("clears it with null or an empty string", async () => {
		await send("PATCH", "/nickname", { nickname: null });
		expect(setNickname).toHaveBeenCalledWith(null);

		setNickname.mockClear();
		await send("PATCH", "/nickname", { nickname: "" });
		expect(setNickname).toHaveBeenCalledWith(null);
	});

	/** discord.js leaves `members.me` unchanged until Discord's member update arrives, so it still held "Testy". */
	it("answers with the nickname Discord set, not the one the cache still holds", async () => {
		const body = (await (await send("PATCH", "/nickname", { nickname: "Helper" })).json()) as { nickname: string };

		expect(body.nickname).toBe("Helper");
	});

	it("rejects one longer than Discord accepts", async () => {
		expect((await send("PATCH", "/nickname", { nickname: "x".repeat(33) })).status).toBe(400);
		expect(setNickname).not.toHaveBeenCalled();
	});

	/** A nickname the bot cannot change is refused with the permission to grant. */
	it("refuses when the bot cannot change its own nickname there", async () => {
		const response = await app(false).request(`/guilds/${GUILD}/settings/nickname`, {
			method: "PATCH",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ nickname: "Helper" }),
		});

		expect(response.status).toBe(400);
		expect(await response.text()).toContain("Change Nickname");
		expect(setNickname).not.toHaveBeenCalled();
	});

	/** Discord's refusal is the useful answer; any other failure carried a host and a path into the page. */
	it("says why Discord refused, and nothing of any other failure", async () => {
		const refused = new DiscordAPIError({ message: "Invalid nickname", code: 50035 }, 50035, 400, "PATCH", "u", {});
		setNickname.mockRejectedValueOnce(refused);
		const told = await send("PATCH", "/nickname", { nickname: "Helper" });

		setNickname.mockRejectedValueOnce(new Error("connect ECONNREFUSED 10.0.0.5:443"));
		const hidden = await send("PATCH", "/nickname", { nickname: "Helper" });

		expect([told.status, await told.text()]).toEqual([400, expect.stringContaining("Invalid nickname")]);
		expect(hidden.status).toBe(500);
		expect(await hidden.text()).not.toContain("ECONNREFUSED");
	});
});
