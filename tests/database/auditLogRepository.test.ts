import { AuditLogConfig } from "@database/models/auditLog.schema";
import { changeAuditLog, getAuditLogConfig, setAuditLogConfig } from "@database/repositories/auditLogRepository";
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
		await changeAuditLog(GUILD, { events: { banAdd: false } });
		await changeAuditLog(GUILD, { channelId: JOINS });

		expect(await getAuditLogConfig(GUILD)).toMatchObject({
			channelId: JOINS,
			enabledLogs: AUDIT_EVENTS.filter((event) => event !== "banAdd"),
			routes: [{ scope: "banAdd", channelId: BANS }],
		});
	});

	/** Two managers can both open the panel while it is off, and the second must not wipe what the first then chose. */
	it("is turned on once, and leaves what is there when somebody else got there first", async () => {
		const made = await Promise.all([MAIN, JOINS].map((channel) => setAuditLogConfig(GUILD, channel, ["all"])));
		expect(made.filter(Boolean)).toHaveLength(1);

		await route("banAdd", BANS);
		expect(await setAuditLogConfig(GUILD, JOINS, ["roleCreate"])).toBe(false);
		expect(await getAuditLogConfig(GUILD)).toMatchObject({
			channelId: made[0] === true ? MAIN : JOINS,
			enabledLogs: ["all"],
			routes: [{ scope: "banAdd", channelId: BANS }],
		});
	});

	/** The panel and the page say what they switched, so two people switching different events must not undo each other. */
	it("switches events without touching the others, and stores every one as all", async () => {
		await setAuditLogConfig(GUILD, MAIN, ["all"]);
		await Promise.all([
			changeAuditLog(GUILD, { events: { banAdd: false, banRemove: true } }),
			changeAuditLog(GUILD, { events: { roleCreate: false } }),
		]);
		const { enabledLogs } = (await getAuditLogConfig(GUILD))!;
		expect(enabledLogs.toSorted()).toEqual(
			AUDIT_EVENTS.filter((event) => event !== "banAdd" && event !== "roleCreate").toSorted(),
		);

		await changeAuditLog(GUILD, { events: { banAdd: true, roleCreate: true } });
		expect((await getAuditLogConfig(GUILD))?.enabledLogs).toEqual(["all"]);
	});

	it("does not bring back a log that was turned off", async () => {
		expect(await route("banAdd", BANS)).toBe(false);
		expect(await changeAuditLog(GUILD, { events: { banAdd: true } })).toBe(false);
		expect(await getAuditLogConfig(GUILD)).toBeNull();
	});
});
