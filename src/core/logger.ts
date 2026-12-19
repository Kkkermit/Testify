import pino from "pino";
import { type LogRecord, type LogRing, logRing, redact, scrubSecrets } from "@core/logRing";
import { colourEnabled } from "@core/terminal";

export type LogLevel = "trace" | "debug" | "info" | "warn" | "error" | "fatal";

export type Logger = pino.Logger;

const LEVELS: Record<number, LogLevel> = { 10: "trace", 20: "debug", 30: "info", 40: "warn", 50: "error", 60: "fatal" };

/** pino takes either `(message)` or `(context, message)`, and the ring wants them apart. */
function splitLogArgs(args: unknown[]): Pick<LogRecord, "message" | "context"> {
	const [first, second] = args;

	if (typeof first === "object" && first !== null) {
		return { context: first as Record<string, unknown>, message: typeof second === "string" ? second : "" };
	}

	return { context: {}, message: typeof first === "string" ? first : "" };
}

/** What pino is handed: the same redacted context the ring keeps, so the terminal and a log collector never see more. */
function safeLogArgs(args: unknown[]): unknown[] {
	const [first, ...rest] = args;
	const scrubbed = rest.map((value) => (typeof value === "string" ? scrubSecrets(value) : value));

	if (first instanceof Error) {
		const [message, ...more] = scrubbed;
		return [{ err: redact(first) }, typeof message === "string" ? message : scrubSecrets(first.message), ...more];
	}
	if (typeof first === "object" && first !== null) return [redact(first), ...scrubbed];
	return [typeof first === "string" ? scrubSecrets(first) : first, ...scrubbed];
}

/** Pretty on a terminal or through `npm run dev:all`'s pipe, JSON otherwise, and every line copied into `ring`. */
export function createLogger(
	level: LogLevel,
	pretty: boolean = process.stdout.isTTY === true || colourEnabled(),
	ring: LogRing = logRing,
	destination?: pino.DestinationStream,
): Logger {
	const options: pino.LoggerOptions = {
		level,
		// The hook below has already turned every error into a redacted plain object.
		serializers: { err: (value: unknown) => value },
		hooks: {
			logMethod(args, method, methodLevel) {
				// Every level is captured, so the console can filter after the fact.
				ring.push({ at: Date.now(), level: LEVELS[methodLevel] ?? "info", ...splitLogArgs([...args]) });

				return method.apply(this, safeLogArgs([...args]) as Parameters<typeof method>);
			},
		},
	};

	// A host's log collector reads `"level":"error"` as an error, and pino's default `"level":50` as nothing at all.
	const json: pino.LoggerOptions = { ...options, formatters: { level: (label) => ({ level: label }) } };
	if (destination !== undefined) return pino(json, destination);
	if (!pretty) return pino(json);

	return pino({
		...options,
		transport: {
			target: "pino-pretty",
			options: { colorize: colourEnabled(), translateTime: "HH:MM:ss", ignore: "pid,hostname" },
		},
	});
}
