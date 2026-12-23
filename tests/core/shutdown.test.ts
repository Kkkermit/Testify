import { type TestifyClient } from "@core/client";
import type * as shutdownModuleType from "@core/shutdown";
import { createMockClient } from "@tests/helpers/mocks";

/** `shutdown()` keeps a module-level flag, so every test needs a fresh module registry. */
function loadShutdown(): {
	shutdown: (client: TestifyClient, reason: string, code?: number) => Promise<void>;
	SHUTDOWN_STEP_MS: number;
	handleProcessSignals: (client: TestifyClient) => void;
	disconnectDatabase: jest.Mock;
	printReloading: jest.Mock;
} {
	let module!: ReturnType<typeof loadShutdown>;

	jest.isolateModules(() => {
		jest.doMock("@database/connection", () => ({ disconnectDatabase: jest.fn(() => Promise.resolve()) }));
		jest.doMock("@lib/bot/banner.util", () => ({ printReloading: jest.fn() }));
		// The steps' own modules load voice, canvas and Mongoose, which cost most of a second per test to load again.
		jest.doMock("@lib/music/musicSession.util", () => ({ destroyAllSessions: jest.fn() }));
		jest.doMock("@lib/bot/activityLog.util", () => ({ activityRecorder: { close: jest.fn() } }));
		jest.doMock("@lib/bot/commandLog.util", () => ({ flushCommandLog: jest.fn() }));
		jest.doMock("@lib/bot/liveFeed.util", () => ({ closeLiveFeed: jest.fn() }));
		jest.doMock("@lib/bot/logArchive.util", () => ({ logArchive: { close: jest.fn() } }));
		jest.doMock("@lib/bot/performance.util", () => ({ stopEventLoopMonitor: jest.fn() }));
		jest.doMock("@lib/info/insights.util", () => ({ flushActivity: jest.fn() }));

		const shutdownModule = jest.requireActual<typeof shutdownModuleType>("@core/shutdown");
		module = {
			...shutdownModule,
			disconnectDatabase: jest.requireMock("@database/connection").disconnectDatabase,
			printReloading: jest.requireMock("@lib/bot/banner.util").printReloading,
		};
	});

	return module;
}

function clientFor(nodeEnv = "production"): TestifyClient {
	return createMockClient({
		env: { DISCORD_OWNER_IDS: [], NODE_ENV: nodeEnv },
		logger: { info: jest.fn(), error: jest.fn(), fatal: jest.fn() },
		timers: { stopAll: jest.fn() },
		destroy: jest.fn(() => Promise.resolve()),
	} as never);
}

let exitSpy: jest.SpyInstance;

beforeEach(() => {
	exitSpy = jest.spyOn(process, "exit").mockImplementation((() => undefined) as never);
});

afterEach(async () => {
	// A signal starts a shutdown nobody awaits, so it has to reach `process.exit` while the spy still stands in for it.
	await new Promise((resolve) => setImmediate(resolve));
	exitSpy.mockRestore();
});

describe("shutdown", () => {
	/** A listener left open holds the port, so a restart cannot bind it and the bot never comes back. */
	it("closes the dashboard listener when there is one", async () => {
		const { shutdown } = loadShutdown();
		const client = clientFor();
		const close = jest.fn(() => Promise.resolve());
		client.api = { close };

		await shutdown(client, "SIGINT");

		expect(close).toHaveBeenCalled();
	});

	it("shuts down normally when the dashboard was never started", async () => {
		const { shutdown } = loadShutdown();
		const client = clientFor();

		await shutdown(client, "SIGINT");

		expect(client.destroy).toHaveBeenCalled();
	});

	/** Shardlens sends every few seconds, so what it holds when the bot stops is lost unless it is told first. */
	it("sends what Shardlens holds before the client goes", async () => {
		const { shutdown } = loadShutdown();
		const client = clientFor();
		const order: string[] = [];
		client.shardlens = { shutdown: jest.fn(() => Promise.resolve(void order.push("shardlens"))) } as never;
		jest.mocked(client.destroy).mockImplementation(() => Promise.resolve(void order.push("destroy")));

		await shutdown(client, "SIGINT");

		expect(order).toEqual(["shardlens", "destroy"]);
	});

	/**
	 * The SDK's default two seconds, plus the second it can then spend spooling what it could not send, would run past
	 * the step, so a database that stopped answering would be logged as a failed shutdown.
	 */
	it("gives Shardlens a flush short enough that its spool still fits in the step", async () => {
		const { shutdown, SHUTDOWN_STEP_MS } = loadShutdown();
		const client = clientFor();
		const stop = jest.fn((_options?: { timeoutMs?: number }) => Promise.resolve());
		client.shardlens = { shutdown: stop } as never;

		await shutdown(client, "SIGINT");

		const spooling = 1_100;
		const timeoutMs = stop.mock.calls[0]?.[0]?.timeoutMs ?? Number.POSITIVE_INFINITY;
		expect(timeoutMs + spooling).toBeLessThanOrEqual(SHUTDOWN_STEP_MS);
	});

	/** The collector inside the bot is where the SDK flushes to, so it has to outlast everything that sends. */
	it("closes the collector inside the bot last", async () => {
		const { shutdown } = loadShutdown();
		const client = clientFor();
		const order: string[] = [];
		client.shardlens = { shutdown: jest.fn(() => Promise.resolve(void order.push("shardlens"))) } as never;
		client.lensTarget = {
			url: undefined,
			ingestKey: undefined,
			readKey: undefined,
			activityKey: undefined,
			inBot: {
				send: () => Promise.resolve(new Response(null)),
				close: () => Promise.resolve(void order.push("collector")),
			},
		};
		jest.mocked(client.destroy).mockImplementation(() => Promise.resolve(void order.push("destroy")));

		await shutdown(client, "SIGINT");

		expect(order).toEqual(["shardlens", "destroy", "collector"]);
	});

	/** One step that threw skipped every step after it, so a listener that would not close left the database open. */
	it("carries on past a step that fails, and exits with an error", async () => {
		const { shutdown, disconnectDatabase } = loadShutdown();
		const client = clientFor();
		client.api = { close: jest.fn(() => Promise.reject(new Error("port stuck"))) };

		await shutdown(client, "SIGINT");

		expect(disconnectDatabase).toHaveBeenCalled();
		expect(client.destroy).toHaveBeenCalled();
		expect(client.logger.error).toHaveBeenCalledWith(
			expect.objectContaining({ step: "dashboard" }),
			expect.any(String),
		);
		expect(exitSpy).toHaveBeenCalledWith(1);
	});

	/**
	 * `server.close()` waits for every open request, so one slow client held the dashboard step until Docker's kill ten
	 * seconds later, and the database was never closed nor the command log and audit trail written.
	 */
	it("carries on past a step that never finishes, and exits with an error", async () => {
		// Mongoose warns when it loads under fake timers, so the module is loaded first.
		const { shutdown, disconnectDatabase, SHUTDOWN_STEP_MS } = loadShutdown();
		jest.useFakeTimers();
		try {
			const client = clientFor();
			client.api = { close: jest.fn(() => new Promise<void>(() => undefined)) };

			const stopped = shutdown(client, "SIGTERM");
			await jest.advanceTimersByTimeAsync(SHUTDOWN_STEP_MS);
			await stopped;

			expect(disconnectDatabase).toHaveBeenCalled();
			expect(client.destroy).toHaveBeenCalled();
			expect(client.logger.error).toHaveBeenCalledWith(
				expect.objectContaining({ step: "dashboard" }),
				expect.any(String),
			);
			expect(exitSpy).toHaveBeenCalledWith(1);
		} finally {
			jest.useRealTimers();
		}
	});

	/** With the database away several steps each waited their full limit, and Docker killed the bot before it closed. */
	it("finishes inside Docker's ten seconds however many steps hang", async () => {
		const { shutdown } = loadShutdown();
		jest.useFakeTimers();
		try {
			const client = clientFor();
			const hang = (): Promise<never> => new Promise(() => undefined);
			client.api = { close: hang };
			client.shardlens = { shutdown: hang } as never;
			jest.mocked(client.destroy).mockImplementation(hang);
			client.lensTarget = { ...client.lensTarget, inBot: { send: hang, close: hang } };

			void shutdown(client, "SIGTERM");
			await jest.advanceTimersByTimeAsync(9_000);

			expect(exitSpy).toHaveBeenCalled();
		} finally {
			jest.useRealTimers();
		}
	});

	/** Two signals in quick succession must not race two teardowns. */
	it("ignores a second call", async () => {
		const { shutdown, disconnectDatabase } = loadShutdown();
		const client = clientFor();

		await shutdown(client, "SIGINT");
		await shutdown(client, "SIGTERM");

		expect(disconnectDatabase).toHaveBeenCalledTimes(1);
	});
});

describe("handleProcessSignals", () => {
	const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

	afterEach(() => {
		for (const signal of signals) process.removeAllListeners(signal);
		process.removeAllListeners("uncaughtException");
		process.removeAllListeners("unhandledRejection");
	});

	it("announces a reload on SIGTERM in development, where tsx restarts the bot", () => {
		const { handleProcessSignals, printReloading } = loadShutdown();
		handleProcessSignals(clientFor("development"));

		process.emit("SIGTERM");

		expect(printReloading).toHaveBeenCalled();
	});

	it("says nothing about reloading in production", () => {
		const { handleProcessSignals, printReloading } = loadShutdown();
		handleProcessSignals(clientFor());

		process.emit("SIGTERM");

		expect(printReloading).not.toHaveBeenCalled();
	});

	it("records an uncaught exception and keeps running", () => {
		const { handleProcessSignals } = loadShutdown();
		const client = clientFor();
		handleProcessSignals(client);

		process.emit("uncaughtException", new Error("boom"));

		expect(client.logger.error).toHaveBeenCalled();
		expect(exitSpy).not.toHaveBeenCalled();
		expect(client.destroy).not.toHaveBeenCalled();
	});

	/** Node terminates on an unhandled rejection by default, and a listener is what opts out of that. */
	it("records an unhandled rejection and keeps running", async () => {
		const { handleProcessSignals, disconnectDatabase } = loadShutdown();
		const client = clientFor();
		handleProcessSignals(client);

		process.emit("unhandledRejection", new Error("boom"), Promise.resolve());
		await Promise.resolve();

		expect(client.logger.error).toHaveBeenCalled();
		expect(exitSpy).not.toHaveBeenCalled();
		expect(disconnectDatabase).not.toHaveBeenCalled();
	});

	/** An unhandled `error` event on an EventEmitter throws, so an absent listener is itself the fatal path. */
	it("listens for the client's own error events", () => {
		const { handleProcessSignals } = loadShutdown();
		const client = clientFor();
		handleProcessSignals(client);

		const listened = (client.on as jest.Mock).mock.calls.map(([event]: [string]) => event);
		expect(listened).toContain("error");
		expect(listened).toContain("shardError");
	});

	/** A shard is one connection of several, so its id belongs in the line that reports it. */
	it("names the shard when one of them fails", () => {
		const { handleProcessSignals } = loadShutdown();
		const client = clientFor();
		handleProcessSignals(client);

		emitOn(client, "shardError", new Error("closed"), 2);

		expect(client.logger.error).toHaveBeenCalledWith(
			expect.objectContaining({ scope: "SHARD_2" }),
			expect.stringContaining("SHARD_2"),
		);
	});

	/** The same fault repeating every frame would bury the one line naming its cause. */
	it("writes one line for a fault that repeats", () => {
		const { handleProcessSignals } = loadShutdown();
		const client = clientFor();
		handleProcessSignals(client);

		for (let index = 0; index < 50; index += 1) process.emit("uncaughtException", new Error("same"));

		expect((client.logger.error as jest.Mock).mock.calls).toHaveLength(1);
	});
});

/** `client.on` is a mock rather than a real emitter, so emitting means calling back what it recorded. */
function emitOn(client: TestifyClient, event: string, ...args: unknown[]): void {
	for (const [name, listener] of (client.on as jest.Mock).mock.calls as [string, (...a: unknown[]) => void][]) {
		if (name === event) listener(...args);
	}
}
