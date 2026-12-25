import { logLine } from "@core/logLine";
import { redact } from "@core/logRing";
import { painter } from "@core/terminal";

const at = new Date(2026, 0, 1, 9, 5, 7).getTime();

describe("logLine", () => {
	it("reads as a time, a level, a tag, a sentence and its fields when colour is off", () => {
		const context = { command: "music play", userId: "900000000000000001", durationMs: 6_100, note: "" };

		expect(logLine({ at, level: "warn", message: "[COMMAND] /music was slow.", context }, painter(false))).toBe(
			'09:05:07 WARN  [COMMAND] /music was slow.  command=music play userId=900000000000000001 durationMs=6100 note=""',
		);
	});

	it("picks out a command in a sentence, and does not take a path for one", () => {
		const colour = painter(true);
		const message = "[X] /ban failed, see /api/health";

		expect(logLine({ at, level: "info", message, context: {} }, colour)).toContain(
			`${colour.bold(colour.cyan("/ban"))} failed, see /api/health`,
		);
	});

	it("puts an error's stack, its other fields and its cause under the line", () => {
		const err = Object.assign(new Error("Missing Access", { cause: new Error("socket closed") }), { code: 50001 });
		const lines = logLine(
			{ at, level: "error", message: "[X_ERROR] Failed.", context: redact({ err }) as Record<string, unknown> },
			painter(false),
		).split("\n");

		expect(lines[0]).toBe("09:05:07 ERROR [X_ERROR] Failed.");
		expect(lines[1]?.trim()).toBe("Error: Missing Access");
		const [code, caused, cause] = lines
			.map((line) => line.trim())
			.filter((line) => !line.startsWith("at "))
			.slice(2);
		expect([code, caused, cause]).toEqual(["code: 50001", "caused by", "Error: socket closed"]);
	});

	it("writes out the codes in a server's name that would clear or recolour the terminal", () => {
		const line = logLine(
			{ at, level: "info", message: "[GUILD] Added.", context: { guildName: "a\u001b[2Jb\u0007" } },
			painter(false),
		);

		expect(line).toBe("09:05:07 INFO  [GUILD] Added.  guildName=a\\x1b[2Jb\\x07");
	});
});
