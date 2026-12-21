import { STORAGE_FULL_EVERY_MS, StorageFullNotice, storageFull } from "@core/storageFull";

const atlasRefusal = (): Error =>
	new Error("you are over your space quota, using 512 MB of 512 MB. Writes are blocked on your cluster.");

describe("storageFull", () => {
	it("reads how full the database is from Atlas's refusal", () => {
		expect(storageFull(atlasRefusal())).toBe("512 MB of 512 MB");
	});

	/** The insights save wraps the driver's error in its own, and every minute's flush logged it anyway. */
	it("finds the refusal inside an error that wraps it", () => {
		const wrapped = new Error("Some activity counts could not be saved.", { cause: atlasRefusal() });

		expect(storageFull(wrapped)).toBe("512 MB of 512 MB");
	});

	it("leaves every other failure alone", () => {
		expect(storageFull(new Error("E11000 duplicate key error"))).toBeNull();
		expect(storageFull("you are over your space quota")).toBeNull();
	});
});

describe("StorageFullNotice", () => {
	/** A full database broke five jobs, the dashboard and every message handler, each logging on its own. */
	it("says it once however many places fail, then how many writes were refused since", () => {
		const logger = { warn: jest.fn() };
		const notice = new StorageFullNotice();

		expect(notice.report(logger, "JOB_REMINDERS", atlasRefusal(), 0)).toBe(true);
		expect(notice.report(logger, "API", atlasRefusal(), 1_000)).toBe(true);
		expect(notice.report(logger, "MESSAGE_HANDLER", atlasRefusal(), STORAGE_FULL_EVERY_MS - 1)).toBe(true);
		expect(logger.warn).toHaveBeenCalledTimes(1);
		expect(logger.warn).toHaveBeenCalledWith(
			{ scope: "JOB_REMINDERS", refusedSince: 0 },
			expect.stringContaining("[DATABASE] MongoDB is full (512 MB of 512 MB)"),
		);

		notice.report(logger, "JOB_STATUS", atlasRefusal(), STORAGE_FULL_EVERY_MS);

		expect(logger.warn).toHaveBeenCalledTimes(2);
		expect(logger.warn).toHaveBeenLastCalledWith({ scope: "JOB_STATUS", refusedSince: 2 }, expect.any(String));
	});

	it("hands any other failure back to its caller", () => {
		const logger = { warn: jest.fn() };

		expect(new StorageFullNotice().report(logger, "API", new Error("boom"), 0)).toBe(false);
		expect(logger.warn).not.toHaveBeenCalled();
	});
});
