import { AuditLogConfig } from "@database/models/auditLog.schema";
import {
	getAuditLogConfig,
	setAuditLogConfig,
	setAuditLogEvents,
	setAuditLogRoute,
} from "@database/repositories/auditLogRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const MAIN = "400000000000000001";
const JOINS = "400000000000000002";
const BANS = "400000000000000003";

describeWithMongo("auditLogRepository", () => {
	it("reads a record from before channels of their own as having none", async () => {
		await AuditLogConfig.collection.insertOne({ guildId: GUILD, channelId: MAIN, enabledLogs: ["all"] });

		expect((await getAuditLogConfig(GUILD))?.routes).toEqual([]);
		expect(await setAuditLogRoute(GUILD, "memberJoin", JOINS)).toBe(true);
		expect((await getAuditLogConfig(GUILD))?.routes).toEqual([{ scope: "memberJoin", channelId: JOINS }]);
	});

	it("keeps both when two channels are chosen at once, and replaces or takes away one", async () => {
		await setAuditLogConfig(GUILD, MAIN, ["all"]);
		await Promise.all([
			setAuditLogRoute(GUILD, "memberJoin", JOINS),
			setAuditLogRoute(GUILD, "banAdd", BANS),
			setAuditLogRoute(GUILD, "Members", MAIN),
		]);
		expect((await getAuditLogConfig(GUILD))?.routes).toHaveLength(3);

		await setAuditLogRoute(GUILD, "banAdd", JOINS);
		await setAuditLogRoute(GUILD, "Members", null);
		const { routes } = (await getAuditLogConfig(GUILD))!;

		expect(routes.toSorted((a, b) => a.scope.localeCompare(b.scope))).toEqual([
			{ scope: "banAdd", channelId: JOINS },
			{ scope: "memberJoin", channelId: JOINS },
		]);
	});

	it("leaves the channels alone when only the events or the main channel change", async () => {
		await setAuditLogConfig(GUILD, MAIN, ["all"], [{ scope: "banAdd", channelId: BANS }]);
		await setAuditLogEvents(GUILD, ["banAdd"]);
		await setAuditLogConfig(GUILD, JOINS, ["banAdd"]);

		expect(await getAuditLogConfig(GUILD)).toMatchObject({
			channelId: JOINS,
			enabledLogs: ["banAdd"],
			routes: [{ scope: "banAdd", channelId: BANS }],
		});
	});

	it("does not bring back a log that was turned off", async () => {
		expect(await setAuditLogRoute(GUILD, "banAdd", BANS)).toBe(false);
		expect(await setAuditLogEvents(GUILD, ["banAdd"])).toBe(false);
		expect(await getAuditLogConfig(GUILD)).toBeNull();
	});
});
