import { DATABASE_DOWN_EVERY_MS, databaseDown, DatabaseDownNotice } from "@core/databaseDown";

const named = (name: string, message = "connect ECONNREFUSED"): Error => Object.assign(new Error(message), { name });

describe("databaseDown", () => {
	it("knows the driver's ways of saying nothing answered, on their own or wrapped", () => {
		const reasons = [
			named("MongoServerSelectionError"),
			named("MongoBulkWriteError"),
			new Error("Operation `users.findOne()` buffering timed out after 10000ms"),
			new Error("Could not save.", { cause: named("MongoNetworkError") }),
		];

		expect(reasons.map(databaseDown)).toEqual([true, true, true, true]);
	});

	it("leaves an answer the database gave alone", () => {
		expect(databaseDown(named("MongoBulkWriteError", "E11000 duplicate key error"))).toBe(false);
		expect(databaseDown(new Error("connect ECONNREFUSED 127.0.0.1:9000"))).toBe(false);
	});
});

/** Every message, job and request failed on its own, so a short outage was hundreds of the same stack. */
it("logs an outage once, then how much failed since", () => {
	const logger = { error: jest.fn() };
	const notice = new DatabaseDownNotice();

	expect(notice.report(logger, "API", named("MongoNetworkError"), 0)).toBe(true);
	expect(notice.report(logger, "JOB_STATUS", named("MongoNetworkError"), 1_000)).toBe(true);
	expect(logger.error).toHaveBeenCalledTimes(1);

	notice.report(logger, "API", named("MongoNetworkError"), DATABASE_DOWN_EVERY_MS);
	expect(logger.error).toHaveBeenLastCalledWith(expect.objectContaining({ failedSince: 1 }), expect.any(String));
	expect(notice.report(logger, "API", new Error("boom"), 0)).toBe(false);
});
