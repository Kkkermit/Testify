import { Hono } from "hono";
import { auditSettings } from "@api/audit";
import { type ApiBindings, guildIdOf } from "@api/context";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { applyMusicSettings, readMusicSettings } from "@lib/music";
import { type MusicPatch, musicPatch } from "@testify/shared";

export const music = new Hono<ApiBindings>();

music.use("*", requireGuild);

music.get("/", async (context) => context.json(await readMusicSettings(guildIdOf(context))));

music.patch("/", async (context) => {
	const guildId = guildIdOf(context);
	const body = await parseBody(context, musicPatch);
	const before = await readMusicSettings(guildId);

	const settings = await applyMusicSettings(guildId, body, context.get("session")?.userId ?? null);
	await auditSettings(context, { action: "music.update", summary: summaryOf(body), before, after: settings });

	return context.json(settings);
});

function summaryOf(patch: MusicPatch): string {
	const parts: string[] = [];

	if (patch.enabled !== undefined) {
		parts.push(patch.enabled ? "Turned the music system on" : "Turned the music system off");
	}
	if (patch.djRoleIds !== undefined) parts.push("Changed which roles may use the music system");

	return parts.join(", ");
}
