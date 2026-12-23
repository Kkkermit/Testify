import { type Context, Hono } from "hono";
import { auditChange, auditSettings } from "@api/audit";
import { type ApiBindings, guildIdOf } from "@api/context";
import { badRequest } from "@api/errors";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { applyTreasure, readTreasure, resetTreasure } from "@lib/economy";
import { type TreasurePatch, treasurePatch } from "@testify/shared";

export const treasure = new Hono<ApiBindings>();

treasure.use("*", requireGuild);

function actorIdOf(context: Context<ApiBindings>): string {
	return context.get("session")?.userId ?? "";
}

treasure.get("/", async (context) => context.json(await readTreasure(guildIdOf(context))));

treasure.patch("/", async (context) => {
	const guildId = guildIdOf(context);
	const body = await parseBody(context, treasurePatch);
	const before = await readTreasure(guildId);

	const result = await applyTreasure(guildId, body, actorIdOf(context));
	if ("problem" in result) throw badRequest(result.problem);

	await auditSettings(context, { action: "treasure.update", summary: summaryOf(body), before, after: result.settings });

	return context.json(result.settings);
});

treasure.post("/reset", async (context) => {
	const guildId = guildIdOf(context);

	const settings = await resetTreasure(guildId, actorIdOf(context));
	await auditChange(context, { action: "treasure.reset", summary: "Reset the treasure settings to their defaults" });

	return context.json(settings);
});

function summaryOf(patch: TreasurePatch): string {
	const { enabled, ...rest } = patch;
	const changed = Object.keys(rest);
	const parts: string[] = [];

	if (enabled !== undefined) parts.push(enabled ? "Turned treasure drops on" : "Turned treasure drops off");
	if (changed.length > 0) parts.push(`Changed the treasure ${changed.join(", ")}`);

	return parts.join(", ");
}
