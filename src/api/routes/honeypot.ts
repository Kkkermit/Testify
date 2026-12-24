import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditChange, auditSettings } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { applyHoneypot, readHoneypotOverview, repostHoneypotWarning } from "@lib/honeypot";
import { type HoneypotPatch, honeypotPatch } from "@testify/shared";

export const honeypot = new Hono<ApiBindings>();

honeypot.use("*", requireGuild);

function summarise(patch: HoneypotPatch): string {
	const parts: string[] = [];
	if (patch.enabled !== undefined) parts.push(patch.enabled ? "Turned the honeypot on" : "Turned the honeypot off");
	if (patch.channelId !== undefined) {
		parts.push(patch.channelId === null ? "Took the trap channel away" : "Moved the trap channel");
	}
	if (patch.exemptPermission !== undefined) parts.push("Changed who may post in the trap");
	if (patch.cleanupHours !== undefined) parts.push("Changed how much a catch deletes");
	if (patch.message !== undefined) parts.push("Reworded the honeypot's warning");
	return parts.join(", ");
}

honeypot.get("/", async (context) => context.json(await readHoneypotOverview(guildOf(context))));

// The trap bans whoever posts in it, so arranging one asks what `/ban` asks.
honeypot.patch("/", requirePermission(PermissionFlagsBits.BanMembers), async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, honeypotPatch);
	const before = await readHoneypotOverview(guild);

	const saved = await applyHoneypot(guild, patch, context.get("session")?.userId ?? null);
	await auditSettings(context, { action: "honeypot.update", summary: summarise(patch), before, after: saved });

	return context.json(saved);
});

honeypot.post("/warning", requirePermission(PermissionFlagsBits.BanMembers), async (context) => {
	const saved = await repostHoneypotWarning(guildOf(context));
	await auditChange(context, { action: "honeypot.warning", summary: "Posted the honeypot's warning again" });

	return context.json(saved);
});
