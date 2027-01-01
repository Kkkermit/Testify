import { ErrorThrottle, SUMMARY_INTERVAL_MS } from "@core/errorThrottle";
import { gatewayRefusal, reportSurvivable } from "@core/resilience";

function loggerSpy(): { error: jest.Mock; warn: jest.Mock } {
	return { error: jest.fn(), warn: jest.fn() };
}

describe("ErrorThrottle", () => {
	/** A gateway fault can throw hundreds of times a second, and the same line that often hides the cause. */
	it("swallows a repeat inside the interval", () => {
		const throttle = new ErrorThrottle();
		throttle.consider("a", 0);

		expect(throttle.consider("a", 1_000)).toBeNull();
		expect(throttle.consider("a", SUMMARY_INTERVAL_MS - 1)).toBeNull();
	});

	/** A job that failed every minute wrote 1,440 identical lines a day. */
	it("says a fault that goes on less and less often, and a new one at once", () => {
		const throttle = new ErrorThrottle();
		const day = 24 * 60;
		const logged = Array.from({ length: day }, (_, minute) => minute).filter(
			(minute) => throttle.consider("a", minute * SUMMARY_INTERVAL_MS) !== null,
		);

		expect(logged.slice(0, 8)).toEqual([0, 1, 3, 7, 15, 31, 63, 123]);
		expect(logged.length).toBeLessThan(32);

		const later = (day + 120) * SUMMARY_INTERVAL_MS;
		expect(throttle.consider("a", later)).not.toBeNull();
		expect(throttle.consider("a", later + SUMMARY_INTERVAL_MS)).toEqual({ suppressed: 0 });
	});

	/** Collapsing everything into one bucket would hide a second, different fault behind the first one. */
	it("keeps different signatures apart", () => {
		const throttle = new ErrorThrottle();
		throttle.consider("a", 0);

		expect(throttle.consider("b", 0)).toEqual({ suppressed: 0 });
	});

	/** A message carrying a unique id makes every occurrence its own signature, which would grow forever. */
	it("stays bounded when every failure is unique", () => {
		const throttle = new ErrorThrottle();

		for (let index = 0; index < 5_000; index += 1) throttle.consider(`unique-${String(index)}`, 0);

		expect(throttle.size).toBeLessThanOrEqual(500);
	});
});

describe("reportSurvivable", () => {
	/** Five jobs each said "something failed and was contained", and none of them said the database was full. */
	it("names a full database instead of logging a contained failure", () => {
		const logger = loggerSpy();
		const full = new Error(
			"you are over your space quota, using 512 MB of 512 MB. Writes are blocked on your cluster.",
		);

		reportSurvivable(logger as never, new ErrorThrottle(), "JOB_REMINDERS", full, 0);

		expect(logger.error).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining("MongoDB is full"));
	});

	/** Everything past this point exists to keep the bot up, so the log has to say that it is still up. */
	it("says the bot is still running", () => {
		const logger = loggerSpy();

		reportSurvivable(logger as never, new ErrorThrottle(), "UNCAUGHT", new Error("boom"), 0);

		expect(logger.error.mock.calls[0]?.[1]).toContain("still running");
	});

	it("turns a thrown non-error into one", () => {
		const logger = loggerSpy();

		reportSurvivable(logger as never, new ErrorThrottle(), "UNHANDLED_REJECTION", "just a string", 0);

		expect(logger.error.mock.calls[0]?.[0]).toMatchObject({ err: expect.any(Error) });
	});
});

describe("gatewayRefusal", () => {
	it("reads the status of a handshake Discord's gateway refused", () => {
		expect(gatewayRefusal(new Error("Unexpected server response: 503"), "SHARD_0")).toBe(503);
		expect(gatewayRefusal(new Error("Unexpected server response: 520"), "GATEWAY")).toBe(520);
	});

	/** A 4xx is the bot's request being wrong, which is worth an error line rather than a shrug. */
	it("ignores a refusal that is not Discord's fault", () => {
		expect(gatewayRefusal(new Error("Unexpected server response: 401"), "SHARD_0")).toBeNull();
		expect(gatewayRefusal(new Error("Unexpected server response: 5030"), "SHARD_0")).toBeNull();
		expect(gatewayRefusal(new Error("connect ECONNREFUSED"), "SHARD_0")).toBeNull();
	});

	it("only speaks for the gateway", () => {
		expect(gatewayRefusal(new Error("Unexpected server response: 503"), "UNCAUGHT")).toBeNull();
		expect(gatewayRefusal(new Error("Unexpected server response: 503"), "JOB_REMINDERS")).toBeNull();
	});
});

describe("reportSurvivable on a refused gateway handshake", () => {
	/** Discord's gateway answering 503 once logged a red line that read like the bot had crashed. */
	it("warns that Discord refused and the bot is retrying, with no error line", () => {
		const logger = loggerSpy();

		reportSurvivable(logger as never, new ErrorThrottle(), "SHARD_0", new Error("Unexpected server response: 503"), 0);

		expect(logger.error).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({ scope: "SHARD_0", status: 503 }),
			expect.stringMatching(/\[SHARD_0\] Discord's gateway refused the connection \(503\).*retrying/),
		);
	});

	it("collapses repeats like any other failure, and counts them", () => {
		const logger = loggerSpy();
		const throttle = new ErrorThrottle();
		const refusal = (): Error => new Error("Unexpected server response: 503");

		reportSurvivable(logger as never, throttle, "SHARD_0", refusal(), 0);
		reportSurvivable(logger as never, throttle, "SHARD_0", refusal(), 1);
		reportSurvivable(logger as never, throttle, "SHARD_0", refusal(), 2);
		expect(logger.warn).toHaveBeenCalledTimes(1);

		reportSurvivable(logger as never, throttle, "SHARD_0", refusal(), SUMMARY_INTERVAL_MS);
		expect(logger.warn).toHaveBeenLastCalledWith(
			expect.objectContaining({ repeatedSince: 2 }),
			expect.stringContaining("2 more times"),
		);
	});

	it("still logs a 4xx from the gateway as an error", () => {
		const logger = loggerSpy();

		reportSurvivable(logger as never, new ErrorThrottle(), "SHARD_0", new Error("Unexpected server response: 401"), 0);

		expect(logger.warn).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledTimes(1);
	});
});
