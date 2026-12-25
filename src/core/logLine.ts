import { type LogLevel, type LogRecord } from "@core/logRing";
import { type Paint, painter } from "@core/terminal";
import { LOG_TAG } from "@testify/shared";

/** One log line as a person reads it: the time, the level, the `[TAG]`, the sentence, its fields and any error under it. */

const LEVEL: Record<LogLevel, (paint: Paint) => (text: string) => string> = {
	trace: (paint) => paint.grey,
	debug: (paint) => paint.blue,
	info: (paint) => paint.green,
	warn: (paint) => (text) => paint.bold(paint.yellow(text)),
	error: (paint) => (text) => paint.bold(paint.red(text)),
	fatal: (paint) => (text) => paint.bold(paint.onRed(text)),
};

const LEVEL_WIDTH = 5;
const INDENT = "         ";

/** A command as people type it, a time taken, or a Discord id: what the eye looks for in a sentence. */
const WORTH_FINDING =
	/(?<command>(?<![\w/.:])\/[a-z][\w-]*(?![\w/]))|(?<took>\b\d[\d,.]*\s?(?:ms|s|m|h|d)\b)|(?<id>\b\d{17,20}\b)/g;

/** A server's name can hold the codes that clear or recolour a terminal, so they are written out rather than obeyed. */
const harmless = (text: string): string =>
	text.replace(/[^\P{Cc}\n\t]/gu, (code) => `\\x${code.charCodeAt(0).toString(16).padStart(2, "0")}`);

function sentence(text: string, paint: Paint): string {
	return text.replace(WORTH_FINDING, (found, command?: string, took?: string) => {
		if (command !== undefined) return paint.bold(paint.cyan(found));
		return took === undefined ? paint.blue(found) : paint.yellow(found);
	});
}

const isDetail = (value: unknown): value is Record<string, unknown> & { stack: string } =>
	typeof value === "object" && value !== null && "stack" in value && typeof value.stack === "string";

function fieldValue(key: string, value: unknown, paint: Paint): string {
	const text = harmless(typeof value === "string" ? value : JSON.stringify(value));
	if (key === "command") return paint.bold(paint.cyan(text));
	if (key.endsWith("Ms")) return paint.yellow(text);
	if (/^\d{17,20}$/.test(text)) return paint.blue(text);
	return typeof value === "string" && /\s|^$/.test(text) ? JSON.stringify(text) : text;
}

/** The stack, then the fields Discord and the database add to an error, then whatever caused it. */
function errorLines(detail: Record<string, unknown> & { stack: string }, paint: Paint): string[] {
	const [first = "", ...frames] = harmless(detail.stack).split("\n");
	const rest = Object.entries(detail).filter(([key]) => !["name", "message", "stack", "cause"].includes(key));
	const { cause } = detail;

	return [
		paint.red(first),
		...frames.map(paint.dim),
		...rest.map(([key, value]) => `${paint.dim(`${key}:`)} ${JSON.stringify(value)}`),
		...(cause === undefined ? [] : [paint.dim("caused by")]),
		...(isDetail(cause) ? errorLines(cause, paint) : cause === undefined ? [] : [JSON.stringify(cause)]),
	];
}

export function logLine(record: Pick<LogRecord, "at" | "level" | "message" | "context">, paint = painter()): string {
	const { at, level, context } = record;
	const message = harmless(record.message);
	const colour = LEVEL[level](paint);
	const tag = LOG_TAG.exec(message);
	const said = message.slice(tag?.[0].length ?? 0).replaceAll("\n", `\n${INDENT}`);
	const quiet = level === "trace" || level === "debug";

	const entries = Object.entries(context).filter(([, value]) => value !== undefined);
	const errors = entries.map(([, value]) => value).filter(isDetail);
	const fields = entries
		.filter(([, value]) => !isDetail(value))
		.map(([key, value]) => `${paint.dim(`${key}=`)}${fieldValue(key, value, paint)}`);

	const parts = [
		paint.dim(new Date(at).toTimeString().slice(0, 8)),
		colour(level.toUpperCase().padEnd(LEVEL_WIDTH)),
		...(tag === null ? [] : [paint.bold((quiet || level === "info" ? paint.magenta : colour)(`[${tag[1] ?? ""}]`))]),
		quiet ? paint.dim(said) : sentence(said, paint),
		...(fields.length === 0 ? [] : [` ${fields.join(" ")}`]),
	];

	return [parts.join(" "), ...errors.flatMap((error) => errorLines(error, paint)).map((line) => INDENT + line)].join(
		"\n",
	);
}
