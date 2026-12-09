import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildIdOf, opensArea } from "@api/context";
import { forbidden } from "@api/errors";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { getTuning, saveTuning } from "@database/repositories/tuningRepository";
import { type AccessArea, type ServerTuning, tuningPatch } from "@testify/shared";

/** A server's pay, starting money, robbing and XP rates, the same record `/economy settings` changes. */
export const guildTuning = new Hono<ApiBindings>();

/** Economy settings and Levelling each write half of this record, so a grant of one screen opens only its half. */
const SCREEN_OF: Record<keyof ServerTuning, AccessArea> = {
	payRate: "economy",
	startingWallet: "economy",
	robbing: "economy",
	xpRate: "levelling",
	xpCooldownSeconds: "levelling",
};

guildTuning.use("*", requireGuild);

guildTuning.get("/", async (context) => context.json(await getTuning(guildIdOf(context))));

guildTuning.patch("/", async (context) => {
	const patch = await parseBody(context, tuningPatch);
	const fields = (Object.keys(SCREEN_OF) as (keyof ServerTuning)[]).filter((field) => patch[field] !== undefined);
	if (fields.some((field) => !opensArea(context, SCREEN_OF[field]))) {
		throw forbidden("not_granted", "Your access to that server does not include this.");
	}
	const before = await getTuning(guildIdOf(context));

	const tuning = await saveTuning(guildIdOf(context), patch, context.get("session")?.userId ?? null);
	await auditChange(context, {
		action: "tuning.update",
		summary: "Changed the economy and XP rates",
		before,
		after: tuning,
	});

	return context.json(tuning);
});
