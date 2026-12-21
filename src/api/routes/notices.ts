import { Hono } from "hono";
import { type ApiBindings, sessionOf } from "@api/context";
import { notFound } from "@api/errors";
import { requireAuth } from "@api/middleware/session";
import { parseParams } from "@api/validate";
import { acknowledgeNotice, readNoticeFeed } from "@lib/notices";
import { noticeParams } from "@testify/shared";

export const notices = new Hono<ApiBindings>();

notices.use("*", requireAuth);

notices.get("/", async (context) => context.json(await readNoticeFeed(sessionOf(context).userId)));

/** A write, so CSRF guards it, and it is what the page sends once the notifications are on screen. */
notices.post("/seen", async (context) =>
	context.json(await readNoticeFeed(sessionOf(context).userId, { markRead: true })),
);

/**
 * The reader's own thumbs up, once per person whichever surface gave it, so asking again answers the same feed; like
 * marking them read, it is theirs and writes no audit record.
 */
notices.post("/:noticeId/ack", async (context) => {
	const { noticeId } = parseParams(context, noticeParams);
	const { userId } = sessionOf(context);

	if ((await acknowledgeNotice(noticeId, userId)) === "gone") {
		throw notFound("notice_not_found", "That notification is not up any more.");
	}
	return context.json(await readNoticeFeed(userId));
});
