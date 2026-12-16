#!/usr/bin/env node
// Prints the next testify/<type>-<nn> branch: one past the highest number the type has used on a remote branch or
// any pull request, open or merged, since merged branches are deleted.
// Usage: node .claude/skills/testify-branch-and-pr/scripts/next-branch.mjs <feature|bugfix|chore|docs>
import { execFileSync } from "node:child_process";

const type = process.argv[2];
if (!["feature", "bugfix", "chore", "docs"].includes(type ?? "")) {
	console.error("Usage: next-branch.mjs <feature|bugfix|chore|docs>");
	process.exit(2);
}
const run = (command, args) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const repo =
	process.env.GITHUB_REPOSITORY ?? /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(run("git", ["remote", "get-url", "origin"]).trim())?.[1];

const names = run("git", ["ls-remote", "--heads", "origin"]).split("\n").map((line) => line.split("\t")[1] ?? "");
try {
	names.push(...run("gh", ["api", "--paginate", `repos/${repo}/pulls?state=all&per_page=100`, "--jq", ".[].head.ref"]).split("\n"));
} catch {
	console.error("Could not list pull requests with gh, so a number used only by a deleted branch may be reused.");
}
const used = names.map((name) => Number(new RegExp(`^(?:refs/heads/)?testify/${type}-(\\d+)$`).exec(name.trim())?.[1] ?? 0));
console.log(`testify/${type}-${String(Math.max(0, ...used) + 1).padStart(2, "0")}`);
