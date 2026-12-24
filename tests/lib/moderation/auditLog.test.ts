import { Collection, PermissionsBitField } from "discord.js";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { AUDIT_EVENTS, writeAuditLog } from "@lib/moderation/auditLog.util";
import { type AuditEntry } from "@lib/moderation/auditPost.util";
import { type AuditRoute } from "@testify/shared";
import { buttonsOf } from "@tests/helpers/containers";
import { createMockChannel, createMockClient, createMockGuild } from "@tests/helpers/mocks";

jest.mock("@database/repositories/auditLogRepository", () => ({ getAuditLogConfig: jest.fn() }));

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

beforeEach(() => jest.clearAllMocks());

/** The list feeds a Discord choice list, which caps at 25. */
it("offers no more events than fit in a Discord choice list", () => {
	expect(AUDIT_EVENTS.length).toBeLessThanOrEqual(25);
});

describe("writeAuditLog", () => {
	it("posts in the channel its group was given, and in the main one otherwise", async () => {
		configured([{ scope: "Members", channelId: MEMBERS }]);

		await writeAuditLog(createMockClient(), guildWhere(), entry("memberJoin"));
		await writeAuditLog(createMockClient(), guildWhere(), entry("roleCreate"));

		expect(channelsSentTo()).toEqual([MEMBERS, MAIN]);
	});

	/** The main channel may be open to more people than the one chosen for this. */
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

	/** Discord refuses a whole message over one link button whose address only this machine opens. */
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
	it("warns rather than throwing when the lookup fails", async () => {
		stored.mockRejectedValue(new Error("mongo down"));
		const client = createMockClient({ logger: { warn: jest.fn() } } as never);

		await expect(writeAuditLog(client, guildWhere(), entry("memberJoin"))).resolves.toBeUndefined();
		expect(client.logger.warn).toHaveBeenCalled();
	});
});
