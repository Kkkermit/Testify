import { painter } from "@core/terminal";
import { BootReport, describeDatabase, nodeTooOld, StartupStopped } from "@lib/bot/startup.util";

const plain = painter(false);

describe("describeDatabase", () => {
	/** It is printed on every start, so it must never carry the password a connection string holds. */
	it("shows the host and database but never the credentials", () => {
		const shown = describeDatabase("mongodb+srv://admin:hunter2@cluster0.example.mongodb.net/testify?retryWrites=true");

		expect(shown).toBe("cluster0.example.mongodb.net · testify");
		expect(shown).not.toContain("hunter2");
	});

	/** The wipe script prints it before the driver refuses a password with a `/` that was never percent-encoded. */
	it("shows nothing of a password that was not percent-encoded", () => {
		expect(describeDatabase("mongodb+srv://admin:hun/ter2@cluster0.example.mongodb.net/testify")).toBe(
			"cluster0.example.mongodb.net · testify",
		);
	});
});

describe("BootReport", () => {
	it("reports a step's result and rethrows its failure after marking it", async () => {
		const lines: string[] = [];
		const report = new BootReport(null, (line) => lines.push(line), plain);

		await expect(
			report.step(
				"Modules",
				() => 3,
				(count) => `${String(count)} loaded`,
			),
		).resolves.toBe(3);
		await expect(
			report.step(
				"Database",
				() => Promise.reject(new Error("down")),
				() => "",
			),
		).rejects.toThrow("down");

		expect(lines[0]).toMatch(/✔ Modules\s+3 loaded/);
		expect(lines[1]).toMatch(/✖ Database/);
	});

	/** Without a terminal every drawn line was filed as an entry of its own, forty-five of them a start. */
	it("hands each step to the logger as one entry with its time where a host collects the output", async () => {
		const logger = { info: jest.fn(), warn: jest.fn() };
		const report = new BootReport(logger as never);

		await report.step(
			"Modules",
			() => 3,
			(count) => `${String(count)} loaded`,
		);
		report.note("warning", "Website", "the pages are not built");

		expect(logger.info.mock.calls).toEqual([
			[{ step: "Modules", durationMs: expect.any(Number) }, expect.stringContaining("3 loaded")],
		]);
		expect(logger.warn.mock.calls).toEqual([[{ step: "Website" }, expect.stringContaining("the pages are not built")]]);
	});

	/** A reload mid-start printed "connected", then the failures its own shutdown caused, as if both were true. */
	it("says nothing once the bot is shutting down, and ends start-up rather than report what that undid", async () => {
		const lines: string[] = [];
		let stopping = false;
		const report = new BootReport(null, (line) => lines.push(line), plain).stopWhen(() => stopping);

		const connecting = report.step(
			"Database",
			() => {
				stopping = true;
				return "ok";
			},
			() => "connected",
		);
		await expect(connecting).rejects.toBeInstanceOf(StartupStopped);
		await expect(
			report.step(
				"Logs",
				() => Promise.reject(new Error("Client must be connected before running operations")),
				() => "",
			),
		).rejects.toBeInstanceOf(StartupStopped);
		report.note("working", "Discord", "logging in…");

		expect(lines).toEqual([]);
	});
});

describe("nodeTooOld", () => {
	it("compares each part as a number, not as text", () => {
		expect(nodeTooOld("v22.22.2", "24.11.0")).toBe(true);
		expect(nodeTooOld("v24.9.0", "24.11.0")).toBe(true);
		expect(nodeTooOld("v24.11.0", "24.11.0")).toBe(false);
		expect(nodeTooOld("v25.0.0", "24.11.0")).toBe(false);
	});
});
