import { StatusSamples } from "@database/models/statusSample.schema";
import { recordStatusSample, type SampleInput, statusSamplesSince } from "@database/repositories/statusRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const at = (minutes: number): Date => new Date(Date.UTC(2026, 0, 1, 0, minutes));
const sample = (minutes: number): SampleInput => ({
	at: at(minutes),
	level: "operational",
	gatewayPingMs: 40,
	databasePingMs: 2,
	eventLoopP99Ms: 21,
});

describeWithMongo("statusRepository", () => {
	/** The status page is public and asks again every few seconds, for a month of heartbeats each time. */
	it("reads the history once between heartbeats, and has each new one at once", async () => {
		await recordStatusSample(sample(0));
		const reads = jest.spyOn(StatusSamples.collection, "find");
		try {
			expect(await statusSamplesSince(at(0))).toEqual([sample(0)]);
			expect(await statusSamplesSince(at(0))).toHaveLength(1);
			expect(reads).toHaveBeenCalledTimes(1);

			await recordStatusSample(sample(5));
			expect(await statusSamplesSince(at(0))).toEqual([sample(0), sample(5)]);
		} finally {
			reads.mockRestore();
		}
	});
});
