import { z } from "zod";

/** The owner console's Logs tab: the levels, the runs kept and the lines read back. */

export const LOG_LEVELS = ["trace", "debug", "info", "warn", "error", "fatal"] as const;

export type ReportedLogLevel = (typeof LOG_LEVELS)[number];

export const LOG_LEVEL_RANK: Record<ReportedLogLevel, number> = {
	trace: 10,
	debug: 20,
	info: 30,
	warn: 40,
	error: 50,
	fatal: 60,
};

/** The `[TAG]` a line opens with, which the terminal and the Logs tab both set apart from its sentence. */
export const LOG_TAG = /^\[([A-Z\d_]+)\]\s*/;

const MAX_LOG_SEARCH = 100;

const FIELD_SEARCH = /^@?([\w.]+)\s*[=:]\s*(\S.*)$/;

const insideJson = (text: string): string =>
	JSON.stringify(text)
		.slice(1, -1)
		.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What a search looks for in a line's fields, which are kept as JSON: `guildId=9…` has to find `"guildId":"9…"`. */
export function logFieldPattern(search: string): RegExp {
	const field = FIELD_SEARCH.exec(search);
	const whole = insideJson(search);
	return new RegExp(
		field === null ? whole : `${whole}|"${insideJson(field[1] ?? "")}":"?${insideJson(field[2] ?? "")}`,
		"i",
	);
}

export const LOG_LIMITS = {
	/** Runs kept, this one included, so the seventh start deletes the oldest. */
	runsKept: 6,
	/** Lines kept for each run, at every level, the oldest going first. */
	linesPerRun: 2_000,
} as const;

/** A run is named by the id it was given when the process started. */
const runId = z.uuid();

export const logQuery = z.object({
	limit: z.coerce.number().int().min(1).max(LOG_LIMITS.linesPerRun).default(200),
	level: z.enum(LOG_LEVELS).default("trace"),
	/** Free text matched against the message and the context, so a guild id finds every line about it. */
	q: z.string().trim().max(MAX_LOG_SEARCH).optional(),
	/** Absent for the run the bot is in now. */
	run: runId.optional(),
	/** Only the lines that say the same thing as one another, named by the id `/logs/groups` gave them. */
	group: z
		.string()
		.regex(/^[\da-f]{16}$/)
		.optional(),
	/** Of a group, only the lines up to this `seq`, so an open one lists what its row was counted from. */
	until: z.coerce.number().int().min(0).optional(),
});

export type LogQuery = z.infer<typeof logQuery>;

export const logGroupsQuery = logQuery.omit({ group: true, until: true });

export const logRunParams = z.object({ runId });

/** The list of runs counts the lines each holds that this level and search would show. */
export const logRunsQuery = logQuery.pick({ level: true, q: true });

export interface LogRun {
	id: string;
	startedAt: string;
	/** When it shut down; null while it runs, and for a run that stopped without shutting down. */
	endedAt: string | null;
	/** Its newest line, which is the nearest thing to an end for a run that stopped without one. */
	lastAt: string | null;
	version: string;
	current: boolean;
	/** How many of its lines the search shows at the level chosen; null without a search. */
	matched: number | null;
	lines: number;
	errors: number;
	warnings: number;
}

export interface LogRuns {
	runs: LogRun[];
	kept: number;
	/** The database could not be read, so only the run in memory is listed. */
	pastUnavailable: boolean;
}

export interface LogLine {
	/** Counts up within its run, so a line keeps its place when newer ones arrive. */
	seq: number;
	at: string;
	level: string;
	message: string;
	/** Structured context, with anything that looked like a secret already removed by the bot. */
	context: Record<string, unknown>;
}

interface LogRead {
	/** The run these lines come from. */
	run: string;
	current: boolean;
	buffered: number;
	capacity: number;
	loggerLevel: ReportedLogLevel;
	/** How many lines were asked for, before `limit` cut the list. */
	matched: number;
}

export interface LogFeed extends LogRead {
	lines: LogLine[];
}

/** The lines of a run that say the same thing, shown as the newest of them. */
export interface LogGroup {
	id: string;
	count: number;
	firstAt: string;
	newest: LogLine;
}

export interface LogGroups extends LogRead {
	groups: LogGroup[];
	/** How many groups there are, before `limit` cut the list. */
	grouped: number;
}
