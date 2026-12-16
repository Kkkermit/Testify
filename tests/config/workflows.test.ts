import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const WORKFLOWS = resolve(__dirname, "..", "..", ".github", "workflows");

/** Each job under `jobs:` with the lines that belong to it, read by indentation so no YAML parser is needed. */
function jobsOf(workflow: string): Map<string, string[]> {
	const jobs = new Map<string, string[]>();
	let inJobs = false;
	let current: string[] | null = null;
	for (const line of workflow.split("\n")) {
		if (/^\S/.test(line)) inJobs = line.startsWith("jobs:");
		if (!inJobs) continue;
		const job = /^ {2}([\w-]+):\s*$/.exec(line);
		if (job?.[1] !== undefined) {
			current = [];
			jobs.set(job[1], current);
		} else current?.push(line);
	}
	return jobs;
}

describe("the workflows", () => {
	/** No job set one, so a hung test run held a runner for GitHub's default of six hours. */
	it("give every job a timeout", () => {
		const files = readdirSync(WORKFLOWS).filter((file) => file.endsWith(".yml"));
		const untimed = files.flatMap((file) =>
			[...jobsOf(readFileSync(join(WORKFLOWS, file), "utf8"))]
				.filter(([, lines]) => !lines.some((line) => /^ {4}timeout-minutes: \d+/.test(line)))
				.map(([job]) => `${file} › ${job}`),
		);

		expect({ jobs: files.length > 0, untimed }).toEqual({ jobs: true, untimed: [] });
	});
});
