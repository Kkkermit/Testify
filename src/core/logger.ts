import pino from "pino";
import { logLine } from "@core/logLine";
import { type LogLevel, type LogRecord, type LogRing, logRing } from "@core/logRing";
import { painter, readByAPerson } from "@core/terminal";

export type Logger = pino.Logger;

const LEVELS: Record<number, LogLevel> = { 10: "trace", 20: "debug", 30: "info", 40: "warn", 50: "error", 60: "fatal" };

/** The four levels Railway and most collectors know; any other word is filed as info. */
const COLLECTED_AS: Record<string, string> = { trace: "debug", fatal: "error" };

/** pino takes `(message)`, `(context, message)` or an error, and everything after this wants the two apart. */
function splitLogArgs([first, second]: unknown[]): Pick<LogRecord, "message" | "context"> {
	const message = typeof second === "string" ? second : "";
	if (first instanceof Error) return { context: { err: first }, message: message === "" ? first.message : message };
	if (typeof first === "object" && first !== null) return { context: first as Record<string, unknown>, message };

	return { context: {}, message: typeof first === "string" ? first : "" };
}

/**
 * Drawn for a person or one JSON object a line for a host to collect, and every line kept in `ring`, which takes the
 * secrets out once for all three.
 */
export function createLogger(
	level: LogLevel,
	drawn: boolean = readByAPerson(),
	ring: LogRing = logRing,
	destination?: pino.DestinationStream,
): Logger {
	const paint = painter();

	const options: pino.LoggerOptions = {
		level,
		base: null,
		messageKey: "message",
		formatters: { level: (label) => ({ level: COLLECTED_AS[label] ?? label }) },
		// The ring has already turned every error into a plain object.
		serializers: { err: (value: unknown) => value },
		hooks: {
			logMethod(args, method, methodLevel) {
				const record = ring.push({ at: Date.now(), level: LEVELS[methodLevel] ?? "info", ...splitLogArgs(args) });

				if (drawn) process.stdout.write(`${logLine(record, paint)}\n`);
				else method.call(this, record.context, record.message);
			},
		},
	};

	return destination === undefined ? pino(options) : pino(options, destination);
}
