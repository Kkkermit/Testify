import { MINUTE_MS } from "@config/constants";
import { type Logger } from "@core/logger";
import { reportStorageFull } from "@core/storageFull";

export const DATABASE_DOWN_EVERY_MS = 10 * MINUTE_MS;

const UNREACHABLE = new Set([
	"MongoServerSelectionError",
	"MongoNetworkError",
	"MongoNetworkTimeoutError",
	"MongoPoolClearedError",
	"MongoNotConnectedError",
	"MongoTopologyClosedError",
	"MongoClientClosedError",
]);

const LOST_MID_WRITE = /\bE(CONN|TIMEDOUT|HOST|PIPE)|^connection .* (timed out|closed)|pool .* was cleared/i;

const CAUSE_DEPTH = 5;

export function databaseDown(reason: unknown): boolean {
	let error = reason;

	for (let depth = 0; depth < CAUSE_DEPTH && error instanceof Error; depth += 1) {
		if (UNREACHABLE.has(error.name) || error.message.includes("buffering timed out")) return true;
		// A bulk write takes the network's message and drops its class.
		if (error.name === "MongoBulkWriteError" && LOST_MID_WRITE.test(error.message)) return true;
		error = error.cause;
	}

	return false;
}

type ErrorLog = Pick<Logger, "error">;

export class DatabaseDownNotice {
	private lastAt: number | null = null;
	private failed = 0;

	report(logger: ErrorLog, scope: string, reason: unknown, now = Date.now()): boolean {
		if (!databaseDown(reason)) return false;

		if (this.lastAt !== null && now - this.lastAt < DATABASE_DOWN_EVERY_MS) {
			this.failed += 1;
			return true;
		}

		logger.error(
			{ err: reason, scope, failedSince: this.failed },
			"[DATABASE_ERROR] MongoDB is not answering, so commands, the dashboard and jobs fail until it does. " +
				"The bot is running and keeps trying. Check that the database is up and still lets this host in.",
		);
		this.lastAt = now;
		this.failed = 0;
		return true;
	}
}

const notice = new DatabaseDownNotice();

export function reportDatabaseDown(logger: ErrorLog, scope: string, reason: unknown): boolean {
	return notice.report(logger, scope, reason);
}

export function reportDatabaseTrouble(logger: Pick<Logger, "warn" | "error">, scope: string, reason: unknown): boolean {
	return reportStorageFull(logger, scope, reason) || reportDatabaseDown(logger, scope, reason);
}
