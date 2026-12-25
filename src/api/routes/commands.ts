import { Hono } from "hono";
import { type ApiBindings, sessionOf } from "@api/context";
import { requireAuth } from "@api/middleware/session";
import { instanceConfig } from "@config/instance";
import { buildCatalogue } from "@lib/bot";

/** Every command the bot has; behind a session because owner commands are filtered by who asks. */
export const commands = new Hono<ApiBindings>().use("*", requireAuth).get("/", (context) => {
	const client = context.get("client");

	return context.json(
		buildCatalogue(client.commands.values(), {
			prefix: instanceConfig().defaultPrefix,
			includeOwnerOnly: client.isOwner(sessionOf(context).userId),
		}),
	);
});
