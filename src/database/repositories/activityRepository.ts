import { mongo, type QueryFilter, Types } from "mongoose";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { ActivityLog, type ActivityRecord } from "@database/models/activityLog.schema";
import { DmLog } from "@database/models/moderation.schema";
import { literalPattern } from "@database/query.util";
import { ACTIVITY_KINDS, type ActivityKind, type ActivityQuery, type ActivitySummary } from "@testify/shared";

type ActivityRow = ActivityRecord & { _id: Types.ObjectId };

export interface StoredActivity extends Omit<ActivityRow, "detail" | "reference"> {
	detail: string | null;
	reference: string | null;
}

/** An entry that worked has neither field, and nor has one from before they were kept. */
const readActivity = (row: ActivityRow): StoredActivity => ({
	...row,
	detail: row.detail ?? null,
	reference: row.reference ?? null,
});

/** The driver gives each entry its `_id` as it sends it, so a batch sent again after it landed in part finds those. */
function alreadyWritten(error: unknown): boolean {
	if (!(error instanceof mongo.MongoBulkWriteError)) return false;
	const writeErrors = [error.writeErrors].flat();
	return writeErrors.length > 0 && writeErrors.every(isDuplicateKey);
}

/** Many at once and unordered, so one entry the database refuses does not cost the rest. */
export async function appendActivity(entries: readonly ActivityRecord[]): Promise<void> {
	if (entries.length === 0) return;
	try {
		await ActivityLog.insertMany(entries, { ordered: false, lean: true });
	} catch (error) {
		if (!alreadyWritten(error)) throw error;
	}
}

function filterOf(query: Omit<ActivityQuery, "before">): QueryFilter<ActivityRecord> {
	const filter: QueryFilter<ActivityRecord> = {};
	if (query.kind !== undefined) filter.kind = query.kind;
	if (query.outcome !== undefined) filter.outcome = query.outcome;
	if (query.developer === "true") filter.developer = true;
	if (query.user !== undefined) filter.actorId = query.user;
	if (query.guild !== undefined) filter.guildId = query.guild;
	if (query.q !== undefined && query.q !== "") filter.name = literalPattern(query.q);
	return filter;
}

/** Newest first, a page at a time after `before`; one more than asked is read to know whether a next page exists. */
export async function activityPage(
	query: ActivityQuery,
	perPage: number,
): Promise<{ entries: StoredActivity[]; nextBefore: string | null }> {
	const filter = filterOf(query);
	if (query.before !== undefined) filter._id = { $lt: new Types.ObjectId(query.before) };

	const found = await ActivityLog.find(filter)
		.sort({ _id: -1 })
		.limit(perPage + 1)
		.lean<ActivityRow[]>()
		.exec();
	const entries = found.slice(0, perPage).map(readActivity);
	return {
		entries,
		nextBefore: found.length > perPage ? (entries.at(-1)?._id.toHexString() ?? null) : null,
	};
}

/** The last day in counts: by kind, failed, refused and owner-only, with the direct messages that came in. */
export async function activitySummary(since: Date): Promise<Omit<ActivitySummary, "since">> {
	const [rows, directMessages] = await Promise.all([
		ActivityLog.aggregate<{ _id: ActivityKind; total: number; failed: number; refused: number; developer: number }>([
			{ $match: { at: { $gte: since } } },
			{
				$group: {
					_id: "$kind",
					total: { $sum: 1 },
					failed: { $sum: { $cond: [{ $eq: ["$outcome", "failed"] }, 1, 0] } },
					refused: { $sum: { $cond: [{ $eq: ["$outcome", "refused"] }, 1, 0] } },
					developer: { $sum: { $cond: ["$developer", 1, 0] } },
				},
			},
		]).exec(),
		DmLog.countDocuments({ createdAt: { $gte: since } }).exec(),
	]);

	const byKind = Object.fromEntries(ACTIVITY_KINDS.map((kind) => [kind, 0])) as Record<ActivityKind, number>;
	let failed = 0;
	let refused = 0;
	let developer = 0;
	for (const row of rows) {
		byKind[row._id] = row.total;
		failed += row.failed;
		refused += row.refused;
		developer += row.developer;
	}
	return {
		total: Object.values(byKind).reduce((sum, count) => sum + count, 0),
		byKind,
		failed,
		refused,
		developer,
		directMessages,
	};
}
