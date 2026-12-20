import { mongo } from "mongoose";
import { DAY_MS } from "@config/constants";
import {
	ChannelDays,
	MemberDays,
	type MemberMoveRecord,
	MemberMoves,
	type ServerDay,
	ServerDays,
} from "@database/models/insights.schema";
import { INSIGHTS_LIMITS } from "@testify/shared";

/** A UTC day as `YYYY-MM-DD`, the key every per-day insights row is stored under. */
export function dayKey(at: Date = new Date()): string {
	return at.toISOString().slice(0, 10);
}

/** The oldest day inside a window of `days`, so `day >=` it selects the whole window. */
export function windowStartDay(days: number, now: Date = new Date()): string {
	return dayKey(new Date(now.getTime() - (days - 1) * DAY_MS));
}

function expiry(now: Date): Date {
	// A day past the window, so the oldest day a window shows is never half reaped.
	return new Date(now.getTime() + (INSIGHTS_LIMITS.retentionDays + 1) * DAY_MS);
}

export interface ActivityBatch {
	servers: { guildId: string; day: string; messages: number; hours: Record<string, number> }[];
	channels: { guildId: string; day: string; channelId: string; messages: number }[];
	members: { guildId: string; day: string; userId: string; messages: number }[];
}

/** What a flush could not write, which alone is tried again: every row is an `$inc`, so a row sent twice counts twice. */
export class UnsavedActivity extends Error {
	constructor(
		readonly unsaved: ActivityBatch,
		options: { cause: unknown },
	) {
		super("Some activity counts could not be saved.", options);
	}
}

/** The rows of one collection's write that did not land: those the database named, or all of them. */
function unsavedRows<Row>(rows: Row[], result: PromiseSettledResult<unknown>): Row[] {
	if (result.status === "fulfilled") return [];
	if (result.reason instanceof mongo.MongoBulkWriteError) {
		const refused = new Set([result.reason.writeErrors].flat().map((writeError) => writeError.index));
		if (refused.size > 0) return rows.filter((_, index) => refused.has(index));
	}
	return rows;
}

async function upsertEach<Row>(
	rows: Row[],
	write: (operations: { updateOne: { filter: object; update: object; upsert: true } }[]) => Promise<unknown>,
	operation: (row: Row) => { filter: object; update: object },
): Promise<void> {
	if (rows.length === 0) return;
	await write(rows.map((row) => ({ updateOne: { ...operation(row), upsert: true } })));
}

/** One bulk write per collection, each row an upserted `$inc`, so a flush costs three round trips however busy. */
export async function saveActivity(batch: ActivityBatch, now: Date = new Date()): Promise<void> {
	const expiresAt = expiry(now);
	const results = await Promise.allSettled([
		upsertEach(
			batch.servers,
			(operations) => ServerDays.bulkWrite(operations, { ordered: false }),
			(row) => ({
				filter: { guildId: row.guildId, day: row.day },
				update: {
					$inc: {
						messages: row.messages,
						...Object.fromEntries(Object.entries(row.hours).map(([hour, count]) => [`hours.${hour}`, count])),
					},
					$setOnInsert: { expiresAt },
				},
			}),
		),
		upsertEach(
			batch.channels,
			(operations) => ChannelDays.bulkWrite(operations, { ordered: false }),
			(row) => ({
				filter: { guildId: row.guildId, day: row.day, channelId: row.channelId },
				update: { $inc: { messages: row.messages }, $setOnInsert: { expiresAt } },
			}),
		),
		upsertEach(
			batch.members,
			(operations) => MemberDays.bulkWrite(operations, { ordered: false }),
			(row) => ({
				filter: { guildId: row.guildId, day: row.day, userId: row.userId },
				update: { $inc: { messages: row.messages }, $setOnInsert: { expiresAt } },
			}),
		),
	]);

	const [servers, channels, members] = results;
	const failed = results.find((result) => result.status === "rejected");
	if (failed === undefined) return;

	throw new UnsavedActivity(
		{
			servers: unsavedRows(batch.servers, servers),
			channels: unsavedRows(batch.channels, channels),
			members: unsavedRows(batch.members, members),
		},
		{ cause: failed.reason },
	);
}

export async function recordMove(
	move: Pick<MemberMoveRecord, "guildId" | "userId" | "username" | "kind">,
	now: Date = new Date(),
): Promise<void> {
	const expiresAt = expiry(now);

	await Promise.all([
		MemberMoves.create({ ...move, at: now, expiresAt }),
		ServerDays.updateOne(
			{ guildId: move.guildId, day: dayKey(now) },
			{ $inc: { [move.kind === "join" ? "joins" : "leaves"]: 1 }, $setOnInsert: { expiresAt } },
			{ upsert: true },
		).exec(),
	]);
}

interface InsightRows {
	days: ServerDay[];
	channels: { channelId: string; messages: number }[];
	members: { userId: string; messages: number }[];
	activeMembers: number;
	firstDay: string | null;
}

export async function readInsightRows(guildId: string, sinceDay: string): Promise<InsightRows> {
	const match = { guildId, day: { $gte: sinceDay } };

	const [days, channels, members, first] = await Promise.all([
		ServerDays.find(match).sort({ day: 1 }).lean<ServerDay[]>().exec(),
		ChannelDays.aggregate<{ _id: string; messages: number }>([
			{ $match: match },
			{ $group: { _id: "$channelId", messages: { $sum: "$messages" } } },
			{ $sort: { messages: -1, _id: 1 } },
			{ $limit: INSIGHTS_LIMITS.topChannels },
		]).exec(),
		MemberDays.aggregate<{ top: { _id: string; messages: number }[]; count: { total: number }[] }>([
			{ $match: match },
			{ $group: { _id: "$userId", messages: { $sum: "$messages" } } },
			{
				$facet: {
					top: [{ $sort: { messages: -1, _id: 1 } }, { $limit: INSIGHTS_LIMITS.topMembers }],
					count: [{ $count: "total" }],
				},
			},
		]).exec(),
		ServerDays.findOne({ guildId }).sort({ day: 1 }).select({ day: 1 }).lean<{ day: string }>().exec(),
	]);

	const facet = members[0];
	return {
		days,
		channels: channels.map((row) => ({ channelId: row._id, messages: row.messages })),
		members: (facet?.top ?? []).map((row) => ({ userId: row._id, messages: row.messages })),
		activeMembers: facet?.count[0]?.total ?? 0,
		firstDay: first?.day ?? null,
	};
}

export async function recentMoves(guildId: string, kind: MemberMoveRecord["kind"]): Promise<MemberMoveRecord[]> {
	return MemberMoves.find({ guildId, kind })
		.sort({ at: -1 })
		.limit(INSIGHTS_LIMITS.recentMoves)
		.lean<MemberMoveRecord[]>()
		.exec();
}
