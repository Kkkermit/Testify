#!/usr/bin/env node
// Prints the next testify/<type>-<nn> branch name: one past the highest number the type has used on a remote branch or
// on any pull request, open or merged, because a merged branch is usually deleted.
import { execFileSync } from "node:child_process";

const USAGE = `Usage: node .claude/skills/testify-branch-and-pr/scripts/next-branch.mjs <feature | bugfix | chore | docs>

Prints a name such as testify/chore-54. Reads the remote's branches with git and every pull request with gh api;
without gh it counts branches only and says so. scripts/release.ts's nextBranch applies the same rule.`;

const TYPES = ["feature", "bugfix", "chore", "docs"];
const run = (command, args) =>
	execFileSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

/** owner/repo, from GITHUB_REPOSITORY or the origin remote. */
function repository() {
	const origin = run("git", ["remote", "get-url", "origin"]).trim();
	return process.env.GITHUB_REPOSITORY ?? /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(origin)?.[1];
}

/** Every branch name on the remote and every pull request's head branch. */
function usedNames() {
	const branches = run("git", ["ls-remote", "--heads", "origin"])
		.split("\n")
		.map((line) => line.split("\t")[1] ?? "");
	try {
		const pulls = run("gh", [
			"api",
			"--paginate",
			`repos/${repository()}/pulls?state=all&per_page=100`,
			"--jq",
			".[].head.ref",
		]);
		return [...branches, ...pulls.split("\n")];
	} catch {
		console.error("Could not list pull requests with gh, so a number used only by a deleted branch may be reused.");
		return branches;
	}
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const type = process.argv[2];
if (!TYPES.includes(type ?? "")) {
	console.log(USAGE);
	process.exit(type === "--help" ? 0 : 2);
}
const pattern = new RegExp(`^(?:refs/heads/)?testify/${type}-(\\d+)$`);
const highest = Math.max(0, ...usedNames().map((name) => Number(pattern.exec(name.trim())?.[1] ?? 0)));
console.log(`testify/${type}-${String(highest + 1).padStart(2, "0")}`);
