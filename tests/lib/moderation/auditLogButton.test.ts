import { Collection, PermissionsBitField } from "discord.js";
import auditLog from "@buttons/auditLog";
import {
	changeAuditLog,
	chooseAuditEvents,
	disableAuditLog,
	getAuditLogConfig,
} from "@database/repositories/auditLogRepository";
import { auditEventsIn } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";
import { createMockChannel, createMockClient, createMockGuild, createMockMember } from "@tests/helpers/mocks";

jest.mock("@database/repositories/auditLogRepository", () => ({
	changeAuditLog: jest.fn(() => Promise.resolve(true)),
	chooseAuditEvents: jest.fn(() => Promise.resolve(true)),
	disableAuditLog: jest.fn(() => Promise.resolve()),
	getAuditLogConfig: jest.fn(),
	setAuditLogConfig: jest.fn(() => Promise.resolve()),
}));

const OWNER = "100000000000000001";
const MAIN = "500000000000000005";
const JOINS = "500000000000000006";
const stored = jest.mocked(getAuditLogConfig);

function pressed({ manager = true, values = [] as string[] } = {}) {
	const channel = createMockChannel({ id: JOINS });
	const guild = createMockGuild({
		channels: { cache: new Collection([[JOINS, channel]]), fetch: () => Promise.resolve(channel) },
	} as never);
	Object.assign(guild.members, { fetch: () => Promise.resolve(createMockMember()) });
	return {
		guild,
		guildId: guild.id,
		user: { id: OWNER },
		values,
		memberPermissions: new PermissionsBitField(manager ? PermissionsBitField.All : 0n),
		isMessageComponent: () => true,
		isStringSelectMenu: () => true,
		isChannelSelectMenu: () => true,
		inCachedGuild: () => true,
		update: jest.fn((_message: never) => Promise.resolve()),
	};
}

async function press(action: string, args: string[] = [], setup: Parameters<typeof pressed>[0] = {}) {
	const interaction = pressed(setup);
	const client = createMockClient({ env: { DASHBOARD_ENABLED: false } } as never);
	await auditLog.run(interaction as never, { client, action, args: [...args, OWNER] });
	return textOf(interaction.update.mock.calls.at(-1)![0]);
}

beforeEach(() => {
	jest.clearAllMocks();
	stored.mockResolvedValue({ guildId: "1", channelId: MAIN, enabledLogs: ["all"], routes: [] } as never);
});

describe("the audit logging panel", () => {
	/** The panel outlives the permission it was opened with, and switching the log off is what a demoted moderator wants. */
	it("refuses somebody who has lost Manage Server since opening it, and changes nothing", async () => {
		await expect(press("off", [], { manager: false })).rejects.toThrow(/manage guild/);

		expect(disableAuditLog).not.toHaveBeenCalled();
		expect(stored).not.toHaveBeenCalled();
	});

	it("saves only the scope whose channel was picked", async () => {
		await press("route", ["Members"], { values: [JOINS] });

		expect(changeAuditLog).toHaveBeenCalledWith(expect.any(String), {
			channelId: undefined,
			enabledLogs: undefined,
			routes: [{ scope: "Members", channelId: JOINS }],
		});
	});

	it("changes only its own group's events, and drops any that are not in it", async () => {
		await press("events", ["Roles"], { values: ["roleCreate", "banAdd"] });

		expect(chooseAuditEvents).toHaveBeenCalledWith(expect.any(String), auditEventsIn("Roles"), ["roleCreate"]);
	});

	it("asks before turning off only when channels would be forgotten", async () => {
		await press("off");
		expect(disableAuditLog).toHaveBeenCalledTimes(1);

		const routes = [{ scope: "Members", channelId: JOINS }];
		stored.mockResolvedValue({ guildId: "1", channelId: MAIN, enabledLogs: ["all"], routes } as never);
		expect(await press("off")).toContain("Turn audit logging off?");
		expect(disableAuditLog).toHaveBeenCalledTimes(1);

		await press("off-yes");
		expect(disableAuditLog).toHaveBeenCalledTimes(2);
	});

	it("changes nothing and says so when the log was turned off while the panel was open", async () => {
		stored.mockResolvedValue(null);

		expect(await press("route", ["Members"], { values: [JOINS] })).toContain("turned off since");
		expect(changeAuditLog).not.toHaveBeenCalled();
	});
});
