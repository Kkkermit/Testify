import { AuditLogConfig } from "@database/models/auditLog.schema";
import {
	changeAuditLog,
	chooseAuditEvents,
	getAuditLogConfig,
	setAuditLogConfig,
} from "@database/repositories/auditLogRepository";
import { AUDIT_EVENTS } from "@testify/shared";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const MAIN = "400000000000000001";
const JOINS = "400000000000000002";
const BANS = "400000000000000003";

const route = (scope: "memberJoin" | "banAdd" | "Members", channelId: string | null) =>
	changeAuditLog(GUILD, { routes: [{ scope, channelId }] });

describeWithMongo("auditLogRepository", () => {
	it("reads a record from before channels of their own as having none", async () => {
		await AuditLogConfig.collection.insertOne({ guildId: GUILD, channelId: MAIN, enabledLogs: ["all"] });

		expect((await getAuditLogConfig(GUILD))?.routes).toEqual([]);
		expect(await route("memberJoin", JOINS)).toBe(true);
		expect((await getAuditLogConfig(GUILD))?.routes).toEqual([{ scope: "memberJoin", channelId: JOINS }]);
	});

	it("keeps both when two channels are chosen at once, and replaces or takes away one", async () => {
		await setAuditLogConfig(GUILD, MAIN, ["all"]);
		await Promise.all([route("memberJoin", JOINS), route("banAdd", BANS), route("Members", MAIN)]);
		expect((await getAuditLogConfig(GUILD))?.routes).toHaveLength(3);

		await changeAuditLog(GUILD, {
			routes: [
				{ scope: "banAdd", channelId: JOINS },
				{ scope: "Members", channelId: null },
			],
		});
		const { routes } = (await getAuditLogConfig(GUILD))!;

		expect(routes.toSorted((a, b) => a.scope.localeCompare(b.scope))).toEqual([
			{ scope: "banAdd", channelId: JOINS },
			{ scope: "memberJoin", channelId: JOINS },
		]);
	});

	it("leaves the channels alone when only the events or the main channel change", async () => {
		await setAuditLogConfig(GUILD, MAIN, ["all"], [{ scope: "banAdd", channelId: BANS }]);
		await changeAuditLog(GUILD, { enabledLogs: ["banAdd"] });
		await changeAuditLog(GUILD, { channelId: JOINS });

		expect(await getAuditLogConfig(GUILD)).toMatchObject({
			channelId: JOINS,
			enabledLogs: ["banAdd"],
			routes: [{ scope: "banAdd", channelId: BANS }],
		});
	});

	/** The panel changes one group at a time, so two people on two groups must not undo each other. */
	it("turns a group's events on and off without touching the others', and stores every one as all", async () => {
		await setAuditLogConfig(GUILD, MAIN, ["all"]);
		await Promise.all([
			chooseAuditEvents(GUILD, ["banAdd", "banRemove"], ["banRemove"]),
			chooseAuditEvents(GUILD, ["roleCreate"], []),
		]);
		const { enabledLogs } = (await getAuditLogConfig(GUILD))!;
		expect(enabledLogs.toSorted()).toEqual(
			AUDIT_EVENTS.filter((event) => event !== "banAdd" && event !== "roleCreate").toSorted(),
		);

		await chooseAuditEvents(GUILD, ["banAdd", "roleCreate"], ["banAdd", "roleCreate"]);
		expect((await getAuditLogConfig(GUILD))?.enabledLogs).toEqual(["all"]);
	});

	it("does not bring back a log that was turned off", async () => {
		expect(await route("banAdd", BANS)).toBe(false);
		expect(await chooseAuditEvents(GUILD, ["banAdd"], ["banAdd"])).toBe(false);
		expect(await getAuditLogConfig(GUILD)).toBeNull();
	});
});
