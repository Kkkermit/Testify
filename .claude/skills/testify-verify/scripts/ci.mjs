#!/usr/bin/env node
// GitHub Actions for a branch or commit, through `gh api` REST only (GraphQL is refused in cloud sessions).
// Usage: node .claude/skills/testify-verify/scripts/ci.mjs [command] [ref]
//   status [branch|run-id]   latest run of each workflow on the branch (default: the current one), or one run,
//                            with each failed job, its failed step and the error lines of its log
//   wait [branch]            waits for every run on the branch's newest commit to finish, then prints status
//   run <workflow> [ref]     starts ci.yml or nightly.yml on a branch (default: the current one)
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const repo =
	process.env.GITHUB_REPOSITORY ?? /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(git("remote", "get-url", "origin"))?.[1];
if (!repo) throw new Error("Could not tell the repository from the origin remote; set GITHUB_REPOSITORY=owner/repo.");

const gh = (path, ...extra) =>
	execFileSync("gh", ["api", path, ...extra], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const json = (path) => JSON.parse(gh(path));
const [command = "status", first, second] = process.argv.slice(2);
const current = () => git("branch", "--show-current");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The newest run of each workflow on the branch, for its newest commit. */
function latestRuns(branch) {
	const runs = json(`repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=30`).workflow_runs;
	if (runs.length === 0) return { sha: undefined, runs: [] };
	const sha = runs[0].head_sha;
	const seen = new Set();
	return { sha, runs: runs.filter((run) => run.head_sha === sha && !seen.has(run.name) && seen.add(run.name)) };
}

const ERROR = /##\[error\]|\berror\b|✕|✗|●|Expected:|Received:|AssertionError|vulnerabilit|severity|exit code [1-9]/i;
const LOUD = /\bFAIL\b|ERR!/;
const NOISE = /##\[group\]|::group::|continue-on-error|Cache|tar -xf|\[command\]|Post job cleanup|^\s*$/;
// A failing Jest test prints its name after ● and the reason on the lines that follow.
const DETAIL = /●|✕/;

function errorLines(jobId) {
	let log;
	try {
		log = gh(`repos/${repo}/actions/jobs/${jobId}/logs`);
	} catch {
		return ["    (the log is not available yet)"];
	}
	const lines = log.split("\n").map((line) => line.replace(/^\S+Z /, "").replace(/\u001b\[[0-9;]*m/g, ""));
	const shown = new Set();
	lines.forEach((line, index) => {
		if (!(ERROR.test(line) || LOUD.test(line)) || NOISE.test(line)) return;
		shown.add(index);
		if (DETAIL.test(line)) for (let i = index + 1; i <= index + 4 && i < lines.length; i += 1) if (!NOISE.test(lines[i])) shown.add(i);
	});
	const picked = [...shown].sort((a, b) => a - b);
	const cut = picked.length > 60 ? [`    … ${String(picked.length - 60)} more lines in the log`] : [];
	return [...picked.slice(0, 60).map((i) => `    ${lines[i].slice(0, 220)}`), ...cut];
}

function status(branch) {
	const { sha, runs } = /^\d+$/.test(branch)
		? (({ head_sha, ...run }) => ({ sha: head_sha, runs: [{ head_sha, ...run }] }))(json(`repos/${repo}/actions/runs/${branch}`))
		: latestRuns(branch);
	if (runs.length === 0) {
		console.log(`No runs on ${branch}. A branch pushed with a workflow's own token starts none; use "run ci.yml ${branch}".`);
		return 1;
	}
	console.log(`${repo} ${branch} @ ${sha.slice(0, 8)}`);
	let failed = 0;
	for (const run of runs) {
		console.log(`${(run.conclusion ?? run.status).padEnd(12)} ${run.name} (${run.event}) ${run.html_url}`);
		if (run.status !== "completed" || run.conclusion === "success" || run.conclusion === "skipped") continue;
		failed += 1;
		for (const job of json(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=50`).jobs) {
			if (job.conclusion === "success" || job.conclusion === "skipped") continue;
			const step = job.steps?.find((one) => one.conclusion === "failure")?.name;
			console.log(`  ✕ ${job.name}${step ? ` — step "${step}"` : ""} (job ${job.id})`);
			if (job.conclusion === "failure") console.log(errorLines(job.id).join("\n"));
		}
	}
	return failed === 0 ? 0 : 1;
}

if (command === "status") process.exitCode = status(first ?? current());
else if (command === "wait") {
	const branch = first ?? current();
	const deadline = Date.now() + 40 * 60 * 1000;
	// A run just started by "run" or a push takes a few seconds to be listed.
	await sleep(20_000);
	for (;;) {
		const { runs } = latestRuns(branch);
		const open = runs.filter((run) => run.status !== "completed");
		if (runs.length > 0 && open.length === 0) break;
		if (Date.now() > deadline) {
			console.log(`Still running after 40 minutes: ${open.map((run) => run.name).join(", ")}`);
			break;
		}
		await sleep(30_000);
	}
	process.exitCode = status(branch);
} else if (command === "run") {
	if (!first) throw new Error("Name the workflow file, such as ci.yml or nightly.yml.");
	const ref = second ?? current();
	execFileSync("gh", ["api", "--method", "POST", `repos/${repo}/actions/workflows/${first}/dispatches`, "-f", `ref=${ref}`]);
	console.log(`Started ${first} on ${ref}. Follow it with: node ${process.argv[1]} wait ${ref}`);
} else {
	console.error("Usage: ci.mjs [status|wait] [branch] | ci.mjs run <workflow.yml> [ref]");
	process.exitCode = 2;
}
