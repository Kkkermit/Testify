import { Hono } from "hono";
import { auditChange, counted } from "@api/audit";
import { actorOf, type ApiBindings, guildOf } from "@api/context";
import { tooManyRequests } from "@api/errors";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { SECOND_MS } from "@config/constants";
import { withoutMarks } from "@lib/format";
import { applyAuditLog, checkAuditTest, readAuditLogOverview, sendAuditLogTest } from "@lib/moderation";
import { type AuditLogConfigResponse, auditLogPatchSchema, type AuditLogTestResult } from "@testify/shared";

export const auditLog = new Hono<ApiBindings>();

auditLog.use("*", requireGuild);

auditLog.get("/", async (context) => context.json(await readAuditLogOverview(guildOf(context))));

auditLog.patch("/", async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, auditLogPatchSchema);
	const before = await readAuditLogOverview(guild);
	const after = await applyAuditLog(guild, patch);

	await auditChange(context, {
		action: "audit-log.update",
		summary: summarise(before, after),
		before: kept(before),
		after: kept(after),
	});

	return context.json(after);
});

auditLog.post("/test", async (context) => {
	const guild = guildOf(context);
	const { id: askedBy } = actorOf(context);
	const verdict = checkAuditTest(guild.id, askedBy);
	if (!verdict.allowed) throw tooManyRequests(Math.ceil(verdict.retryAfterMs / SECOND_MS));

	const sent = await sendAuditLogTest(context.get("client"), guild, askedBy);
	const arrived = sent.results.filter(({ delivered }) => delivered).length;
	await auditChange(context, {
		action: "audit-log.test",
		summary: `Sent an audit log test, which reached ${String(arrived)} of ${String(sent.results.length)} channels`,
		after: { reached: arrived, of: sent.results.length },
	});

	return context.json({
		results: sent.results.map((one) => ({ ...one, reason: one.reason === null ? null : withoutMarks(one.reason) })),
	} satisfies AuditLogTestResult);
});

function kept({ enabled, channelId, events, routes }: AuditLogConfigResponse): Record<string, unknown> {
	return { enabled, channelId, events: events.length, routes };
}

function summarise(before: AuditLogConfigResponse, after: AuditLogConfigResponse): string {
	if (!after.enabled) return "Turned audit logging off";
	if (!before.enabled) return "Turned audit logging on";

	const parts: string[] = [];
	if (before.channelId !== after.channelId) parts.push("Moved the log channel");
	if (JSON.stringify(before.routes) !== JSON.stringify(after.routes))
		parts.push("Changed which channel each log goes to");
	if (JSON.stringify(before.events) !== JSON.stringify(after.events))
		parts.push(`Now logging ${counted(after.events.length, "event")}`);

	return parts.length === 0 ? "Changed the audit log settings" : parts.join(", ");
}
