import { type LogRecord, logRing } from "@core/logRing";
import { findLogRun, readLogLines } from "@database/repositories/logRepository";
import { groupOf } from "@lib/bot/logGroups.util";
import {
	LOG_LEVEL_RANK,
	LOG_LIMITS,
	type LogFeed,
	type LogGroups,
	type LogLine,
	type LogQuery,
	type ReportedLogLevel,
} from "@testify/shared";

/** What the Logs tab reads: the run going now from memory, so it works while the database is down, and older ones from it. */

interface Found {
	run: string;
	current: boolean;
	/** Newest first. */
	records: LogRecord[];
	matched: number;
	held: number;
}

/** Null for a run that is not kept. */
async function find({ run, level, q }: Omit<LogQuery, "limit">, limit: number): Promise<Found | null> {
	const search = q === undefined ? {} : { search: q };
	if (run === undefined || run === logRing.run.id) {
		const { lines, matched } = logRing.recent({ limit, minLevel: level, ...search });
		return { run: logRing.run.id, current: true, records: lines, matched, held: logRing.size };
	}

	if ((await findLogRun(run)) === null) return null;
	const { lines, matched, held } = await readLogLines(run, { limit, minRank: LOG_LEVEL_RANK[level], ...search });
	const records = lines.map(({ seq, at, level: stored, message, context }) => ({
		seq,
		at: at.getTime(),
		level: stored as ReportedLogLevel,
		message,
		context: storedContext(context),
	}));
	return { run, current: false, records, matched, held };
}

const facts = ({ run, current, held }: Found, loggerLevel: ReportedLogLevel) => ({
	run,
	current,
	buffered: held,
	capacity: LOG_LIMITS.linesPerRun,
	// Nothing below this is ever written, so an empty list at `trace` means the bot is quiet rather than broken.
	loggerLevel,
});

const asLine = ({ seq, at, level, message, context }: LogRecord): LogLine => ({
	seq,
	at: new Date(at).toISOString(),
	level,
	message,
	context,
});

export async function readLogFeed(query: LogQuery, loggerLevel: ReportedLogLevel): Promise<LogFeed | null> {
	const { group, until = Infinity, limit } = query;
	const found = await find(query, group === undefined ? limit : LOG_LIMITS.linesPerRun);
	if (found === null) return null;

	const wanted =
		group === undefined
			? found.records
			: found.records.filter((record) => record.seq <= until && groupOf(record) === group);
	return {
		...facts(found, loggerLevel),
		lines: wanted.slice(0, limit).map(asLine),
		matched: group === undefined ? found.matched : wanted.length,
	};
}

/** Grouped over every line that matches rather than the page shown, so each count is the whole run's. */
export async function readLogGroups(
	query: Omit<LogQuery, "group" | "until">,
	loggerLevel: ReportedLogLevel,
): Promise<LogGroups | null> {
	const found = await find(query, LOG_LIMITS.linesPerRun);
	if (found === null) return null;

	const groups = [...Map.groupBy(found.records, groupOf)];
	return {
		...facts(found, loggerLevel),
		groups: groups.slice(0, query.limit).flatMap(([id, records]) => {
			const newest = records[0];
			const first = records.at(-1);
			if (newest === undefined || first === undefined) return [];
			return [{ id, count: records.length, firstAt: new Date(first.at).toISOString(), newest: asLine(newest) }];
		}),
		grouped: groups.length,
		matched: found.matched,
	};
}

/** What was stored as JSON comes back as the object it was; anything else reads as an empty context. */
function storedContext(text: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(text);
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}
