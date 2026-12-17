import { Hono } from "hono";
import { type ApiBindings, guildOf } from "@api/context";
import { requireGuild } from "@api/middleware/session";
import { readMemberCounts } from "@lib/info";
import { TimedCache } from "@lib/infra";
import { type MemberCounts } from "@testify/shared";

export const memberCount = new Hono<ApiBindings>();

memberCount.use("*", requireGuild);

/** Fetching every member is a gateway request per call, so a page left open or reloaded reads a recent count instead. */
const FRESH_FOR_MS = 60_000;

/**
 * Keyed by guild, so bounded by how many servers the bot is in. A count still being read is shared too: the shard's
 * gateway sends are rate-limited for every server on it, so a burst of requests must not become a burst of fetches.
 */
const recent = new TimedCache<MemberCounts>(FRESH_FOR_MS);

memberCount.get("/", async (context) => {
	const guild = guildOf(context);

	return context.json(await recent.get(guild.id, () => readMemberCounts(guild)));
});
