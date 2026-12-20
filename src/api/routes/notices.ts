import { Hono } from "hono";
import { type ApiBindings, sessionOf } from "@api/context";
import { requireAuth } from "@api/middleware/session";
import { readNoticeFeed } from "@lib/notices";

export const notices = new Hono<ApiBindings>();

notices.use("*", requireAuth);

notices.get("/", async (context) => context.json(await readNoticeFeed(sessionOf(context).userId)));

/** A write, so CSRF guards it, and it is what the page sends once the notifications are on screen. */
notices.post("/seen", async (context) =>
	context.json(await readNoticeFeed(sessionOf(context).userId, { markRead: true })),
);
