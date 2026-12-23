import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { requireAuth } from "@api/middleware/session";
import { type TestifyClient } from "@core/client";
import { statusReport } from "@lib/bot";

/** Reused briefly, so a page left open in several tabs costs one database ping rather than one each. */
const FRESH_MS = 5_000;

type Report = ReturnType<typeof statusReport>;

/** The report being built is shared too, so a burst of requests while it builds waits on the one. */
let cached: { at: number; report: Report } | null = null;

export function forgetStatus(): void {
	cached = null;
}

function freshReport(client: TestifyClient): Report {
	const now = Date.now();

	if (cached === null || now - cached.at > FRESH_MS) {
		const entry = { at: now, report: statusReport(client, { now }) };
		cached = entry;
		// A failure is not kept, so the next request asks again rather than reading the same error for five seconds.
		entry.report.catch(() => {
			if (cached === entry) cached = null;
		});
	}

	return cached.report;
}

/** Public, on the website too: it names no server and no member, only whether the bot is up. */
export const status = new Hono<ApiBindings>();

status.get("/", async (context) => context.json((await freshReport(context.get("client"))).summary));

/** A route of its own, since the public one is mounted before the session is read and must answer without a database. */
export const statusDetails = new Hono<ApiBindings>();

statusDetails.use("*", requireAuth);
statusDetails.get("/", async (context) => context.json((await freshReport(context.get("client"))).details));
