#!/usr/bin/env node
// Before a release: what develop would ship. After one: whether the tag, the GitHub Release, the image and the
// nightly all happened. Reads git and `gh api` REST only.
// Usage: node .claude/skills/testify-release/scripts/release-check.mjs            what would ship next
//        node .claude/skills/testify-release/scripts/release-check.mjs 2.7.0      what happened for 2.7.0
import { execFileSync } from "node:child_process";

const run = (command, args) =>
	execFileSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }).trim();
const repo =
	process.env.GITHUB_REPOSITORY ?? /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(run("git", ["remote", "get-url", "origin"]))?.[1];
const api = (path) => {
	try {
		return JSON.parse(run("gh", ["api", path]));
	} catch {
		return undefined;
	}
};
const versionOn = (ref) => JSON.parse(run("git", ["show", `${ref}:package.json`])).version;
const version = process.argv[2];

run("git", ["fetch", "--quiet", "--tags", "origin", "develop", "main"]);
const tags = run("git", ["tag", "--list", "release/v*", "--sort=-v:refname"]).split("\n").filter(Boolean);

if (version === undefined) {
	const develop = versionOn("origin/develop");
	const main = versionOn("origin/main");
	console.log(`develop ${develop} · main ${main} · newest tag ${tags[0] ?? "none"}`);
	if (tags.includes(`release/v${develop}`)) console.log(`develop's ${develop} is already tagged, so the next release needs a bump.`);
	const merged = run("git", ["log", "--merges", "--format=%s", "origin/main..origin/develop"])
		.split("\n")
		.map((line) => /^Merge pull request #(\d+) from \S+\/(\S+)/.exec(line))
		.filter(Boolean)
		.filter((match) => match[2] !== "develop");
	console.log(merged.length === 0 ? "Nothing has merged into develop since main." : `${String(merged.length)} pull requests on develop and not on main:`);
	for (const [, number, branch] of merged) console.log(`  #${number} ${branch}  ${api(`repos/${repo}/pulls/${number}`)?.title ?? ""}`);
	const open = api(`repos/${repo}/pulls?state=open&base=main&head=${repo.split("/")[0]}:develop`) ?? [];
	console.log(open[0] ? `Open release pull request: #${String(open[0].number)} ${open[0].title}` : "No release pull request is open.");
	process.exit(0);
}

const tag = `release/v${version}`;
const problems = [];
const sha = api(`repos/${repo}/git/ref/tags/${tag}`)?.object?.sha;
console.log(sha ? `tag      ${tag} at ${sha.slice(0, 8)}` : `tag      ${tag} does not exist`);
if (!sha) problems.push("no tag");

const release = api(`repos/${repo}/releases/tags/${tag}`);
if (release) {
	const generated = /^## What's Changed/m.test(release.body ?? "");
	console.log(`release  "${release.name}" ${release.html_url}${generated ? " (GitHub's generated notes: the pull request had no ## Release notes)" : ""}`);
	if (generated) problems.push("generated notes");
} else {
	console.log("release  none");
	problems.push("no GitHub Release");
}

if (sha) {
	for (const workflow of ["Release", "CI"]) {
		const found = api(`repos/${repo}/actions/runs?head_sha=${sha}&per_page=20`)?.workflow_runs?.find((one) => one.name === workflow);
		if (!found) {
			console.log(`${workflow.padEnd(8)} no run for the tagged commit`);
			continue;
		}
		const jobs = api(`repos/${repo}/actions/runs/${String(found.id)}/jobs`)?.jobs ?? [];
		const summary = jobs.map((job) => `${job.name}: ${job.conclusion ?? job.status}`).join(", ");
		console.log(`${workflow.padEnd(8)} ${found.conclusion ?? found.status} (${summary})`);
		if (found.conclusion !== "success") problems.push(`${workflow} ${String(found.conclusion ?? found.status)}`);
	}
}

if (sha) {
	const image = api(`users/${repo.split("/")[0]}/packages/container/${repo.split("/")[1].toLowerCase()}/versions?per_page=10`);
	if (Array.isArray(image)) {
		const tagged = image.some((one) => one.metadata?.container?.tags?.includes(version));
		console.log(`image    ${tagged ? `ghcr.io/${repo.toLowerCase()}:${version} published` : `no image tagged ${version} among the newest ten`}`);
		if (!tagged) problems.push("no image tag");
	} else {
		console.log("image    the package listing was refused here; the Release run's Docker image job above is the evidence");
	}
}

const nightly = api(`repos/${repo}/actions/runs?branch=main&event=schedule&per_page=1`)?.workflow_runs?.[0];
if (nightly) console.log(`nightly  ${nightly.conclusion ?? nightly.status} on ${nightly.created_at.slice(0, 10)} ${nightly.html_url}`);
console.log(problems.length === 0 ? "All present." : `Missing or failed: ${problems.join(", ")}`);
process.exit(problems.length === 0 ? 0 : 1);
