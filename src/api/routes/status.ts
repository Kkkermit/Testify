import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { statusReport } from "@lib/bot";
import { type StatusResponse } from "@testify/shared";

/** Reused briefly, so a page left open in several tabs costs one database ping rather than one each. */
const FRESH_MS = 5_000;

/** The report being built is shared too, so a burst of requests while it builds waits on the one. */
let cached: { at: number; body: Promise<StatusResponse> } | null = null;

export function forgetStatus(): void {
	cached = null;
}

/** Public, on the website too: it names no server and no member, only how the bot itself is doing. */
export const status = new Hono<ApiBindings>();

status.get("/", async (context) => {
	const client = context.get("client");
	const now = Date.now();

	if (cached === null || now - cached.at > FRESH_MS) {
		const entry = { at: now, body: statusReport(client, { now }) };
		cached = entry;
		// A failure is not kept, so the next request asks again rather than reading the same error for five seconds.
		entry.body.catch(() => {
			if (cached === entry) cached = null;
		});
	}

	return context.json(await cached.body);
});
