#!/usr/bin/env node
// Shows a branch's GitHub Actions runs with the error lines of every failed job, waits for them, or starts a workflow.
// It uses `gh api` REST only, which works where `gh pr` and `gh run` (GraphQL) are refused.
import { execFileSync } from "node:child_process";

const USAGE = `Usage: node .claude/skills/testify-verify/scripts/ci.mjs <command> [ref]

  status [branch | run-id]   the newest run of each workflow on the branch (default: the current branch), or one run,
                             with each failed job, its failed step and the error lines from its log
  wait [branch]              waits up to 40 minutes for every run on the branch's newest commit, then prints status
  run <workflow.yml> [ref]   starts ci.yml or nightly.yml on a branch (default: the current branch)

Exits 0 when everything shown passed, 1 when a run failed or none exists, 2 on a usage error.
The repository comes from GITHUB_REPOSITORY, or else from the origin remote.`;

const WAIT_LIMIT_MS = 40 * 60 * 1000;
const POLL_MS = 30_000;
// A run just started by a push or by "run" takes a few seconds to be listed.
const FIRST_POLL_MS = 20_000;
const MAX_LOG_LINES = 60;

// ── GitHub ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const quietly = { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] };
const gh = (path, ...extra) => execFileSync("gh", ["api", path, ...extra], quietly);
const json = (path) => JSON.parse(gh(path));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const repo =
	process.env.GITHUB_REPOSITORY ??
	/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(git("remote", "get-url", "origin"))?.[1];
if (!repo) throw new Error("Could not tell the repository from the origin remote; set GITHUB_REPOSITORY=owner/repo.");

/** The newest run of each workflow for the branch's newest commit. */
function latestRuns(branch) {
	const runs = json(`repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=30`).workflow_runs;
	if (runs.length === 0) return { sha: undefined, runs: [] };
	const sha = runs[0].head_sha;
	const seen = new Set();
	return { sha, runs: runs.filter((run) => run.head_sha === sha && !seen.has(run.name) && seen.add(run.name)) };
}

/** One run by its id, in the same shape. */
function oneRun(id) {
	const run = json(`repos/${repo}/actions/runs/${id}`);
	return { sha: run.head_sha, runs: [run] };
}

// ── Reading a failed job's log ──────────────────────────────────────────────────────────────────────────────────────

const ERROR = /##\[error\]|\berror\b|✕|✗|●|Expected:|Received:|AssertionError|vulnerabilit|severity|exit code [1-9]/i;
const SHOUTED = /\bFAIL\b|ERR!/; // Case matters: "fail-on-cache-miss" is not a failure.
const NOISE = /##\[group\]|::group::|continue-on-error|Cache|tar -xf|\[command\]|Post job cleanup|^\s*$/;
// A failing Jest test prints its name after ● or ✕, and the reason on the lines that follow.
const HAS_DETAIL_BELOW = /●|✕/;

/** The lines of a job's log that say what failed, without timestamps and colour codes. */
function errorLines(jobId) {
	let log;
	try {
		log = gh(`repos/${repo}/actions/jobs/${jobId}/logs`);
	} catch {
		return ["    (the log is not available yet)"];
	}
	const lines = log.split("\n").map((line) => line.replace(/^\S+Z /, "").replace(/\u001b\[[0-9;]*m/g, ""));
	const keep = new Set();
	lines.forEach((line, index) => {
		if (!(ERROR.test(line) || SHOUTED.test(line)) || NOISE.test(line)) return;
		keep.add(index);
		if (!HAS_DETAIL_BELOW.test(line)) return;
		for (let below = index + 1; below <= index + 4 && below < lines.length; below += 1) {
			if (!NOISE.test(lines[below])) keep.add(below);
		}
	});
	const picked = [...keep].sort((a, b) => a - b);
	const shown = picked.slice(0, MAX_LOG_LINES).map((index) => `    ${lines[index].slice(0, 220)}`);
	return picked.length > MAX_LOG_LINES
		? [...shown, `    … ${String(picked.length - MAX_LOG_LINES)} more lines in the log`]
		: shown;
}

// ── Commands ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Prints the runs and every failed job; returns the exit code. */
function status(target) {
	const { sha, runs } = /^\d+$/.test(target) ? oneRun(target) : latestRuns(target);
	if (runs.length === 0) {
		console.log(
			`No runs on ${target}. A branch pushed with a workflow's own token starts none; use "run ci.yml ${target}".`,
		);
		return 1;
	}
	console.log(`${repo} ${target} @ ${sha.slice(0, 8)}`);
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

async function waitFor(branch) {
	const deadline = Date.now() + WAIT_LIMIT_MS;
	await sleep(FIRST_POLL_MS);
	for (;;) {
		const { runs } = latestRuns(branch);
		const open = runs.filter((run) => run.status !== "completed");
		if (runs.length > 0 && open.length === 0) break;
		if (Date.now() > deadline) {
			console.log(`Still running after 40 minutes: ${open.map((run) => run.name).join(", ")}`);
			break;
		}
		await sleep(POLL_MS);
	}
	return status(branch);
}

function start(workflow, ref) {
	gh(`repos/${repo}/actions/workflows/${workflow}/dispatches`, "--method", "POST", "-f", `ref=${ref}`);
	console.log(`Started ${workflow} on ${ref}. Follow it with: node ${process.argv[1]} wait ${ref}`);
	return 0;
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const [command = "status", first, second] = process.argv.slice(2);
const branch = () => git("branch", "--show-current");

if (command === "status") process.exitCode = status(first ?? branch());
else if (command === "wait") process.exitCode = await waitFor(first ?? branch());
else if (command === "run" && first) process.exitCode = start(first, second ?? branch());
else {
	console.log(USAGE);
	process.exitCode = command === "--help" ? 0 : 2;
}
