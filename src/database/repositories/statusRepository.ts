import { DAY_MS } from "@config/constants";
import { type StatusSample, StatusSamples } from "@database/models/statusSample.schema";
import { ReadCache } from "@database/readCache.util";
import { STATUS_LIMITS } from "@testify/shared";

export type SampleInput = Omit<StatusSample, "expiresAt">;

const RETENTION_MS = STATUS_LIMITS.historyDays * DAY_MS;

/** The status page asks for the month's 8,640 heartbeats every few seconds, and only the next one changes the answer. */
const history = new ReadCache<SampleInput[]>();

export async function recordStatusSample(sample: SampleInput): Promise<void> {
	await StatusSamples.create({ ...sample, expiresAt: new Date(sample.at.getTime() + RETENTION_MS) });
	history.clear();
}

export async function statusSamplesSince(since: Date): Promise<SampleInput[]> {
	return history.read(since.toISOString(), () =>
		StatusSamples.find({ at: { $gte: since } }, { _id: 0, expiresAt: 0, __v: 0 })
			.sort({ at: 1 })
			.lean<SampleInput[]>()
			.exec(),
	);
}

export async function firstStatusSampleAt(): Promise<Date | null> {
	const first = await StatusSamples.findOne({}, { at: 1 }).sort({ at: 1 }).lean<{ at: Date }>().exec();

	return first?.at ?? null;
}
