import { setTimeout as sleep } from "node:timers/promises";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { SECOND_MS } from "@config/constants";

/** Longer than any ordinary write takes, so one Discord is holding up does not hold up everybody behind it. */
const MAX_WAIT_MS = 20 * SECOND_MS;

const lastWrite = new Map<string, Promise<void>>();

/** Most screens read a record, change it and save it whole, so writes to one address that overlap would lose one. */
export const inTurn = createMiddleware<ApiBindings>(async (context, next) => {
	if (context.req.method === "GET" || context.req.method === "HEAD") {
		await next();
		return;
	}

	const address = context.req.path;
	const { promise: finished, resolve: finish } = Promise.withResolvers<void>();
	const before = lastWrite.get(address);
	lastWrite.set(address, finished);

	try {
		if (before !== undefined) await Promise.race([before, sleep(MAX_WAIT_MS, undefined, { ref: false })]);
		await next();
	} finally {
		if (lastWrite.get(address) === finished) lastWrite.delete(address);
		finish();
	}
});
