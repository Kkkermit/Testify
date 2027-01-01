import { createHash } from "node:crypto";
import { type LogRecord } from "@core/logRing";

/** Which log lines say the same thing, so the owner console can show them once with a count. */

const REFERENCE = /\b([Rr]eference(?: is)?:? )[A-Z\d]{6}\b/g;
const DISCORD_ID = /\d{17,20}/g;
/** The machine behind a name can change between two tries; its port says which service it is. */
const ADDRESS = /\b\d{1,3}(?:\.\d{1,3}){3}:(\d{1,5})\b/g;

/**
 * What varies between two lines saying the same thing: a UUID, a database id, a date, a number or a duration. A word
 * keeps its own digits (`E11000`, `v2.10.9`), and a status or a code keeps its number, which names the failure.
 */
const VARIES =
	/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b|\b[\da-f]{24,64}\b|\b\d{4}-\d\d-\d\d(?:T[\d:.]+Z?)?\b|(?<kept>\b(?:status|code|http)\W{1,2}\d+|[a-z_]\w*(?:\.\w+)*)|\b\d+(?:[.,:]\d+)*(?:\s?(?:ms|[smhd]|seconds?|minutes?|hours?|days?))?\b/gi;

function sameWords(text: string): string {
	return text
		.replace(REFERENCE, "$1#")
		.replace(DISCORD_ID, "#")
		.replace(ADDRESS, "port$1")
		.replace(VARIES, (_found, kept?: string) => kept ?? "#");
}

const isError = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" &&
	value !== null &&
	"stack" in value &&
	(typeof value.stack === "string" || ("message" in value && typeof value.message === "string"));

/** The fields that say which part of the bot a line is about, or why it was written, where its sentence does not. */
const ABOUT = ["command", "event", "handler", "step", "where", "code", "status", "reason"] as const;

const plain = (value: unknown): unknown =>
	typeof value === "string" ? sameWords(value) : typeof value === "object" ? null : value;

/** What went wrong, down through what caused it: "fetch failed" is a dozen faults until its cause is read. */
function failureOf(error: unknown): unknown {
	if (!isError(error)) return plain(error);
	const { name, code, status, message, stack, cause } = error;
	return [name, code, status, sameWords(String(message ?? stack)), failureOf(cause)];
}

/** The same level, tag, sentence and first error, leaving out what varies, about the same part of the bot for the same reason. */
export function logGroupId({ level, message, context }: Pick<LogRecord, "level" | "message" | "context">): string {
	const failure = failureOf(Object.values(context).find(isError));
	const said = JSON.stringify([level, sameWords(message), ABOUT.map((field) => plain(context[field])), failure]);

	return createHash("sha256").update(said).digest("hex").slice(0, 16);
}

/** A record never changes once it is kept, and the run going now is grouped again every few seconds. */
const known = new WeakMap<LogRecord, string>();

export function groupOf(record: LogRecord): string {
	const held = known.get(record);
	if (held !== undefined) return held;

	const id = logGroupId(record);
	known.set(record, id);
	return id;
}
