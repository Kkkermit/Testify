import { Collection, PermissionsBitField } from "discord.js";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { type AuditAct, actFor } from "@lib/moderation/auditActs.util";
import { clearAuditCatches, expectCatch, expectWayBack } from "@lib/moderation/auditCatches.util";
import { writeAuditLog } from "@lib/moderation/auditLog.util";
import { type AuditEntry } from "@lib/moderation/auditPost.util";
import { type AuditRoute } from "@testify/shared";
import { buttonsOf } from "@tests/helpers/containers";
import { createMockChannel, createMockClient, createMockGuild } from "@tests/helpers/mocks";

jest.mock("@database/repositories/auditLogRepository", () => ({ getAuditLogConfig: jest.fn() }));
jest.mock("@lib/moderation/auditActs.util", () => ({ actFor: jest.fn() }));

const MAIN = "400000000000000001";
const MEMBERS = "400000000000000002";
const DELETED = "400000000000000009";

const stored = jest.mocked(getAuditLogConfig);
const sent = jest.fn((_channelId: string, _message: never) => Promise.resolve({}));

function guildWhere(closed: string[] = []) {
	const channels = [MAIN, MEMBERS].map((id) => {
		const allowed = closed.includes(id) ? 0n : PermissionsBitField.All;
		return createMockChannel({
			id,
			send: (message: never) => sent(id, message),
			permissionsFor: () => new PermissionsBitField(allowed),
		} as never);
	});
	return createMockGuild({ channels: { cache: new Collection(channels.map((one) => [one.id, one])) } as never });
}

function configured(routes: AuditRoute[] = [], enabledLogs = ["all"]): void {
	stored.mockResolvedValue({ guildId: "1", channelId: MAIN, enabledLogs, routes } as never);
}

const entry = (event: AuditEntry["event"], more: Partial<AuditEntry> = {}): AuditEntry => ({
	event,
	emoji: "👤",
	title: "Something",
	tone: "plain",
	lines: [],
	...more,
});

const channelsSentTo = (): string[] => sent.mock.calls.map(([channelId]) => channelId);

beforeEach(() => {
	jest.clearAllMocks();
	clearAuditCatches();
	jest.mocked(actFor).mockResolvedValue(null);
});

describe("writeAuditLog", () => {
	it("posts in the channel its group was given, and in the main one otherwise", async () => {
		configured([{ scope: "Members", channelId: MEMBERS }]);

		await writeAuditLog(createMockClient(), guildWhere(), entry("memberJoin"));
		await writeAuditLog(createMockClient(), guildWhere(), entry("roleCreate"));

		expect(channelsSentTo()).toEqual([MEMBERS, MAIN]);
	});

	it("posts nowhere when that channel was deleted or refuses the bot", async () => {
		configured([{ scope: "Members", channelId: DELETED }]);
		await writeAuditLog(createMockClient(), guildWhere(), entry("memberJoin"));

		configured([{ scope: "Members", channelId: MEMBERS }]);
		await writeAuditLog(createMockClient(), guildWhere([MEMBERS]), entry("memberJoin"));

		expect(sent).not.toHaveBeenCalled();
	});

	it("leaves out an event that is off", async () => {
		configured([], ["banAdd"]);

		await writeAuditLog(createMockClient(), guildWhere(), entry("memberJoin"));

		expect(sent).not.toHaveBeenCalled();
	});

	it("posts nothing when nobody can say what changed", async () => {
		configured();
		const unsure = entry("memberUpdate", { needsAct: true, source: { actions: [] } });
		await writeAuditLog(createMockClient(), guildWhere(), unsure);
		expect(sent).not.toHaveBeenCalled();

		jest.mocked(actFor).mockResolvedValue({ by: null, reason: null, rule: null } as AuditAct);
		await writeAuditLog(createMockClient(), guildWhere(), unsure);
		expect(sent).toHaveBeenCalledTimes(1);
	});

	it("names a moderator the bot had not met", async () => {
		configured();
		const client = createMockClient({ users: { fetch: () => Promise.resolve({ username: "mandy" }) } } as never);
		jest.mocked(actFor).mockResolvedValue({ by: { id: "2", name: null }, reason: null, rule: null } as AuditAct);

		await writeAuditLog(client, guildWhere(), entry("banAdd", { source: { actions: [] } }));

		expect(JSON.stringify(sent.mock.calls[0]?.[1])).toContain("[@mandy](https://discord.com/users/2)");
	});

	it("links to the dashboard only where Discord would take the link", async () => {
		configured();
		const linked = async (DASHBOARD_BASE_URL: string): Promise<unknown[]> => {
			const env = { DASHBOARD_ENABLED: true, DASHBOARD_BASE_URL };
			const client = createMockClient({ env } as never);
			await writeAuditLog(client, guildWhere(), entry("memberJoin", { screen: "/members/1" }));
			return buttonsOf(sent.mock.calls.at(-1)![1]).map(({ url }) => url);
		};

		expect(await linked("http://localhost:3000")).toEqual([]);
		expect(await linked("https://testify.example.com")).toEqual([
			"https://testify.example.com/guilds/400000000000000004/members/1",
		]);
	});

	/** Audit logging is a side effect; it must never take the originating action down. */
	it("warns rather than throwing when a post fails, unless the bot has left that server", async () => {
		configured();
		sent.mockRejectedValue(new Error("Missing Access"));
		const guild = guildWhere();
		const warningsIn = async (servers: string[]): Promise<number> => {
			const client = createMockClient({
				guilds: { cache: new Collection(servers.map((id) => [id, guild])) },
				logger: { warn: jest.fn() },
			} as never);
			await expect(writeAuditLog(client, guild, entry("roleDelete"))).resolves.toBeUndefined();
			return jest.mocked(client.logger.warn).mock.calls.length;
		};

		expect(await warningsIn([guild.id])).toBe(1);
		expect(await warningsIn([])).toBe(0);
		sent.mockResolvedValue({});
	});
});

describe("what a honeypot's catch sets off", () => {
	const CAUGHT = "100000000000000001";
	const OTHER = "100000000000000002";
	const guild = guildWhere();
	const client = createMockClient();
	const SET_OFF = ["memberLeave", "banAdd", "banRemove", "messageDelete"] as const;

	const about = (event: AuditEntry["event"], id = CAUGHT): AuditEntry =>
		entry(event, { title: event, person: { id, bot: false, is: "gone" }, source: { actions: [] } });
	const cleared = (...writers: string[]): AuditEntry =>
		entry("messageDelete", { title: "cleared", writers, source: { actions: [] } });
	const by = (id: string): AuditAct => ({ by: { id, name: "mandy" }, reason: null, rule: null }) as AuditAct;
	const posted = async (...entries: AuditEntry[]): Promise<number> => {
		sent.mockClear();
		for (const one of entries) await writeAuditLog(client, guild, one);
		return sent.mock.calls.length;
	};

	it("is not posted beside it, while a ban of somebody else is", async () => {
		configured();
		expectCatch(guild.id, CAUGHT, Promise.resolve(true));

		expect(await posted(...SET_OFF.map((event) => about(event)), about("messageDelete"), cleared(CAUGHT))).toBe(0);
		expect(await posted(...SET_OFF.map((event) => about(event, OTHER)))).toBe(4);
		expect(await posted(cleared(CAUGHT, OTHER), cleared(), about("memberJoin"))).toBe(3);
		expect(await posted(about("honeypotCatch"))).toBe(1);
	});

	it("is posted as usual when the catch's own post is off or has nowhere to go, or it did not go through", async () => {
		configured([], [...SET_OFF]);
		expectCatch(guild.id, CAUGHT, Promise.resolve(true));
		expect(await posted(...SET_OFF.map((event) => about(event)))).toBe(4);

		configured([{ scope: "honeypotCatch", channelId: DELETED }]);
		expect(await posted(...SET_OFF.map((event) => about(event)))).toBe(4);

		configured();
		expectCatch(guild.id, CAUGHT, Promise.resolve(false));
		expect(await posted(...SET_OFF.map((event) => about(event)))).toBe(4);
	});

	/** Whoever read the code in the log could use it first, and Discord can announce an invite before it answers with one. */
	it("never shows an invite the honeypot made, until somebody else deletes it", async () => {
		const invited = (inviteCode: string): AuditEntry => entry("inviteUpdate", { inviteCode, source: { actions: [] } });
		configured([], ["inviteUpdate"]);
		const { promise, resolve } = Promise.withResolvers<{ code: string }>();
		expectWayBack(guild.id, promise);
		expectWayBack(guild.id, Promise.resolve(null));

		const announced = posted(invited("back"));
		resolve({ code: "back" });
		expect(await announced).toBe(0);
		expect(await posted(invited("back"), invited("theirs"))).toBe(1);
		jest.mocked(actFor).mockResolvedValueOnce(by(OTHER));
		expect(await posted(invited("back"))).toBe(1);
	});

	it("is told from a moderator's ban of the same person, by who gave it or by coming second", async () => {
		configured();
		expectCatch(guild.id, CAUGHT, Promise.resolve(true));

		jest.mocked(actFor).mockResolvedValueOnce(by(OTHER));
		expect(await posted(about("banAdd"))).toBe(1);
		jest.mocked(actFor).mockResolvedValueOnce(by(client.user!.id));
		expect(await posted(about("banAdd"))).toBe(0);
		expect(await posted(about("banAdd"))).toBe(1);
		jest.mocked(actFor).mockResolvedValueOnce(by(client.user!.id));
		expect(await posted(cleared(CAUGHT))).toBe(1);
	});

	it("is over a few seconds after the unban, however long the ban took", async () => {
		jest.useFakeTimers();
		configured();
		const { promise, resolve } = Promise.withResolvers<boolean>();
		expectCatch(guild.id, CAUGHT, promise);
		jest.advanceTimersByTime(60_000);
		const waiting = posted(about("banAdd"));
		resolve(true);
		expect(await waiting).toBe(0);

		jest.advanceTimersByTime(6_000);
		expect(await posted(about("memberLeave"))).toBe(1);
		jest.useRealTimers();
	});
});
