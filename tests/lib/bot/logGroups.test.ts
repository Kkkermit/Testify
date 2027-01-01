import { ServiceError } from "@core/errors";
import { redact } from "@core/logRing";
import { logGroupId } from "@lib/bot/logGroups.util";

type Line = Parameters<typeof logGroupId>[0];

const line = (message: string, context: Record<string, unknown> = {}, level: Line["level"] = "error"): Line => ({
	level,
	message,
	context: redact(context) as Record<string, unknown>,
});

const failed = (message: string, code: number | string): Error => Object.assign(new Error(message), { code });

const fetchFailed = (code: string): Error => new TypeError("fetch failed", { cause: failed("No connection", code) });

describe("which log lines say the same thing", () => {
	it.each([
		[
			"its fields",
			line("[API_REFUSED] Requests turned away.", { refused: { scanner: 4 }, lookedFor: ["/.env"] }),
			line("[API_REFUSED] Requests turned away.", { refused: { unauthorised: 1 } }),
		],
		[
			"a reference and who it happened to",
			line("[COMMAND_ERROR] /ban failed. Its reference is 0A1B2C.", { userId: "1", err: new Error("boom") }),
			line("[COMMAND_ERROR] /ban failed. Its reference is ZZTOP9.", { userId: "2", err: new Error("boom") }),
		],
		[
			"a time taken",
			line("[COMMAND] /ban took 980ms to answer, try 1 of 3."),
			line("[COMMAND] /ban took 3.2s to answer, try 2 of 3."),
		],
		[
			"the ids and numbers inside its error",
			line("[EVENT_ERROR] Failed.", {
				err: new Error("No <@900000000000000001> in 6f0d7c1e-2a4b-4c8d-9e1f-0a2b3c4d5e6f"),
			}),
			line("[EVENT_ERROR] Failed.", {
				err: new Error("No <@900000000000000002> in 1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b"),
			}),
		],
		[
			"the machine that refused, at one port",
			line("[EVENT_ERROR] Failed.", { err: new Error("connect ECONNREFUSED 10.0.0.4:27017") }),
			line("[EVENT_ERROR] Failed.", { err: new Error("connect ECONNREFUSED 10.0.0.9:27017") }),
		],
	])("counts two lines that differ only in %s as one", (_what, first, second) => {
		expect(logGroupId(first)).toBe(logGroupId(second));
	});

	it.each([
		["level", line("[DB] Slow.", {}, "warn"), line("[DB] Slow.", {}, "error")],
		["tag", line("[BAN] Failed."), line("[KICK] Failed.")],
		[
			"error, in one command",
			line("[COMMAND_ERROR] /ban failed.", { err: new Error("Missing Permissions") }),
			line("[COMMAND_ERROR] /ban failed.", { err: new Error("Unknown Member") }),
		],
		[
			"command, with one error",
			line("[SERVICE] No answer, so a command failed.", { command: "weather", err: new Error("timeout") }),
			line("[SERVICE] No answer, so a command failed.", { command: "cat", err: new Error("timeout") }),
		],
		[
			"handler, with one error",
			line("[MESSAGE_HANDLER_ERROR] Failed.", { handler: "afk", err: new Error("timeout") }),
			line("[MESSAGE_HANDLER_ERROR] Failed.", { handler: "levelling", err: new Error("timeout") }),
		],
		[
			"error code, under one message",
			line("[EVENT_ERROR] Failed.", { err: failed("Refused", 50_001) }),
			line("[EVENT_ERROR] Failed.", { err: failed("Refused", 50_013) }),
		],
		[
			"HTTP status",
			line("[EVENT_ERROR] Failed.", { err: new Error("HTTP 404 from example.com") }),
			line("[EVENT_ERROR] Failed.", { err: new Error("HTTP 500 from example.com") }),
		],
		[
			"port",
			line("[EVENT_ERROR] Failed.", { err: new Error("connect ECONNREFUSED 127.0.0.1:27017") }),
			line("[EVENT_ERROR] Failed.", { err: new Error("connect ECONNREFUSED 127.0.0.1:2333") }),
		],
		[
			"error's cause",
			line("[EVENT_ERROR] Failed.", { err: fetchFailed("ENOTFOUND") }),
			line("[EVENT_ERROR] Failed.", { err: fetchFailed("CERT_HAS_EXPIRED") }),
		],
		[
			"service's status",
			line("[SERVICE] No answer.", { err: new ServiceError("Weather", null, 401) }),
			line("[SERVICE] No answer.", { err: new ServiceError("Weather", null, 404) }),
		],
		[
			"code field, which the sentence says to read",
			line("[AUTOMOD] Refused, and the code field is its reason.", { code: 50_035 }),
			line("[AUTOMOD] Refused, and the code field is its reason.", { code: 50_001 }),
		],
	])("keeps two lines that differ in their %s apart", (_what, first, second) => {
		expect(logGroupId(first)).not.toBe(logGroupId(second));
	});
});
