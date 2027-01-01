import { SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { reportSurvivable } from "@core/resilience";
import { disconnectDatabase } from "@database/connection";
import { activityRecorder } from "@lib/bot/activityLog.util";
import { printReloading } from "@lib/bot/banner.util";
import { flushCommandLog } from "@lib/bot/commandLog.util";
import { closeLiveFeed } from "@lib/bot/liveFeed.util";
import { logArchive } from "@lib/bot/logArchive.util";
import { stopEventLoopMonitor } from "@lib/bot/performance.util";
import { flushActivity } from "@lib/info/insights.util";
import { destroyAllSessions } from "@lib/music/musicSession.util";

let stopping = false;

const WHY: Record<string, string> = {
	SIGINT: "Ctrl+C was pressed",
	SIGTERM: "the host asked it to, as a deploy or a restart does",
	dashboard: "an owner shut it down from the dashboard, and only the host can start it again",
};

/** Docker kills a container ten seconds after asking it to stop, so one step that hangs must not hold back the rest. */
export const SHUTDOWN_STEP_MS = 3 * SECOND_MS;

export const SHUTDOWN_MS = 7 * SECOND_MS;

const LATE_STEP_MS = 250;

/** After giving up on a send, the SDK can take another second writing what is left to its spool, inside the same step. */
const LENS_FLUSH_MS = SHUTDOWN_STEP_MS / 2;

async function withinTime(run: () => unknown, ms: number): Promise<void> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`It did not finish within ${String(ms)}ms.`)), ms);
	});

	try {
		await Promise.race([Promise.resolve().then(run), late]);
	} finally {
		clearTimeout(timer);
	}
}

/** True from the first signal on, so start-up stops instead of reporting what shutting down undid. */
export function isShuttingDown(): boolean {
	return stopping;
}

export async function shutdown(client: TestifyClient, reason: string, code = 0): Promise<void> {
	if (stopping) return;
	stopping = true;

	const started = Date.now();
	client.logger.info(
		{ reason, uptimeMs: started - client.startedAt },
		`[SHUTDOWN] Shutting down because ${WHY[reason] ?? reason}.`,
	);

	// In this order, and each on its own, so one that fails or hangs cannot leave the database open or a log unflushed.
	const steps: [step: string, run: () => unknown][] = [
		["timers", () => client.timers.stopAll()],
		["eventLoop", stopEventLoopMonitor],
		["music", destroyAllSessions],
		["dashboard", () => client.api?.close()],
		["liveFeed", () => closeLiveFeed(client)],
		// Counted messages live in memory until a flush, so the last minute's are written before the database goes.
		["insights", () => flushActivity(client.logger)],
		["commandLog", () => flushCommandLog(client)],
		["activityLog", () => activityRecorder.close(client.logger)],
		// Before the archive closes, so anything it says on the way out is kept, and before the client it listens to goes.
		["shardlens", () => client.shardlens?.shutdown({ timeoutMs: LENS_FLUSH_MS })],
		["logArchive", () => logArchive.close(client.logger)],
		["database", disconnectDatabase],
		["discord", () => client.destroy()],
		// Last, so everything the SDK flushed above has reached it.
		["collector", () => client.lensTarget.inBot?.close()],
	];

	let failed = false;
	const deadline = Date.now() + SHUTDOWN_MS;
	for (const [step, run] of steps) {
		try {
			await withinTime(run, Math.max(LATE_STEP_MS, Math.min(SHUTDOWN_STEP_MS, deadline - Date.now())));
		} catch (error) {
			failed = true;
			client.logger.error(
				{ err: toError(error), step },
				"[SHUTDOWN_ERROR] One step of shutting down failed. The step field says which, and the others still run.",
			);
		}
	}

	client.logger.info({ reason, durationMs: Date.now() - started }, "[SHUTDOWN] Stopped.");
	process.exit(failed && code === 0 ? 1 : code);
}

/** Makes Ctrl+C and `docker stop` shut down cleanly. */
export function handleProcessSignals(client: TestifyClient): void {
	process.once("SIGINT", () => void shutdown(client, "SIGINT"));

	process.once("SIGTERM", () => {
		// `tsx watch` restarts the bot with SIGTERM, so in development it means a file was saved.
		if (client.env.NODE_ENV === "development") printReloading();
		void shutdown(client, "SIGTERM");
	});

	// Nothing here exits: an unexpected failure is recorded and the process carries on.
	const throttle = new ErrorThrottle();

	process.on("uncaughtException", (error) => {
		reportSurvivable(client.logger, throttle, "UNCAUGHT", error);
	});

	process.on("unhandledRejection", (reason) => {
		reportSurvivable(client.logger, throttle, "UNHANDLED_REJECTION", reason);
	});

	// An unhandled `error` event on an EventEmitter throws, so the client's are caught here.
	client.on("error", (error) => {
		reportSurvivable(client.logger, throttle, "GATEWAY", error);
	});

	client.on("shardError", (error, shardId) => {
		reportSurvivable(client.logger, throttle, `SHARD_${String(shardId)}`, error);
	});
}
