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

/** Every script a step runs, `run:` and `github-script`'s `script:`, with its line, read by indentation like `jobsOf`. */
function scriptsOf(workflow: string): { line: number; text: string }[] {
	const scripts: { line: number; text: string }[] = [];
	const lines = workflow.split("\n");
	for (const [index, line] of lines.entries()) {
		const step = /^(\s*)(?:- )?(?:run|script):\s*(.*)$/.exec(line);
		if (step === null) continue;
		const indent = (step[1] ?? "").length;
		const body = [step[2] ?? ""];
		for (const next of lines.slice(index + 1)) {
			if (next.trim() !== "" && next.length - next.trimStart().length <= indent) break;
			body.push(next);
		}
		scripts.push({ line: index + 1, text: body.join("\n") });
	}
	return scripts;
}

const workflowFiles = (): string[] => readdirSync(WORKFLOWS).filter((file) => file.endsWith(".yml"));

describe("the workflows", () => {
	/**
	 * An expression is pasted into the script before the shell reads it, so a branch name, a title or an input written
	 * as `$(…)` would run as a command with the job's token. Values reach a script through `env:` instead.
	 */
	it("never write an expression into a script a step runs", () => {
		const injected = workflowFiles().flatMap((file) =>
			scriptsOf(readFileSync(join(WORKFLOWS, file), "utf8"))
				.filter((script) => script.text.includes("${{"))
				.map((script) => `${file}:${String(script.line)}`),
		);

		expect(injected).toEqual([]);
	});

	/** Both run with the repository's secrets and a writing token, on behalf of a pull request anybody can open. */
	it("never trigger on events that hand a fork's code the repository's secrets", () => {
		const risky = workflowFiles().filter((file) =>
			/^\s*(pull_request_target|workflow_run)\s*:/m.test(readFileSync(join(WORKFLOWS, file), "utf8")),
		);

		expect(risky).toEqual([]);
	});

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
