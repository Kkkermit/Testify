import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { applyAuditLog, readAuditLogOverview } from "@lib/moderation";
import { type AuditLogConfigResponse, auditLogPutSchema } from "@testify/shared";

export const auditLog = new Hono<ApiBindings>();

auditLog.use("*", requireGuild);

auditLog.get("/", async (context) => context.json(await readAuditLogOverview(guildOf(context))));

auditLog.put("/", async (context) => {
	const guild = guildOf(context);
	const next = await parseBody(context, auditLogPutSchema);
	const before = await readAuditLogOverview(guild);
	const after = await applyAuditLog(guild, next);

	await auditChange(context, {
		action: "audit-log.update",
		summary: summarise(before, after),
		before: kept(before),
		after: kept(after),
	});

	return context.json(after);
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
	if (before.events.length !== after.events.length) parts.push(`Now logging ${String(after.events.length)} events`);

	return parts.length === 0 ? "Changed the audit log settings" : parts.join(", ");
}
