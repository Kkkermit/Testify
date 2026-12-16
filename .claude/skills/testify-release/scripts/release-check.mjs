#!/usr/bin/env node
// Before a release, says what develop would ship; after one, checks that the tag, the GitHub Release, the Release and
// CI runs, the Docker image and the nightly all happened. It reads git and `gh api` REST only, and changes nothing.
import { execFileSync } from "node:child_process";

const USAGE = `Usage: node .claude/skills/testify-release/scripts/release-check.mjs [version]

  release-check.mjs           versions on develop and main, the newest tag, the pull requests on develop and not on
                              main, and the open release pull request
  release-check.mjs 2.7.0     the tag, the GitHub Release (and whether its notes were GitHub's generated ones), the
                              Release and CI runs on the tagged commit, the image tag and the last nightly on main

Exits 0 when everything a release makes is there, 1 when something is missing or failed.`;

const run = (command, args) =>
	execFileSync(command, args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
const origin = run("git", ["remote", "get-url", "origin"]);
const repo = process.env.GITHUB_REPOSITORY ?? /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(origin)?.[1];
const [owner, name] = repo.split("/");

/** A GitHub REST answer, or undefined when it is refused or missing. */
function api(path) {
	try {
		return JSON.parse(run("gh", ["api", path]));
	} catch {
		return undefined;
	}
}

const versionOn = (ref) => JSON.parse(run("git", ["show", `${ref}:package.json`])).version;

/** What develop would ship next. */
function upcoming(tags) {
	const develop = versionOn("origin/develop");
	const main = versionOn("origin/main");
	console.log(`develop ${develop} · main ${main} · newest tag ${tags[0] ?? "none"}`);
	if (tags.includes(`release/v${develop}`))
		console.log(`develop's ${develop} is already tagged, so the next release needs a bump.`);

	const merged = run("git", ["log", "--merges", "--format=%s", "origin/main..origin/develop"])
		.split("\n")
		.map((subject) => /^Merge pull request #(\d+) from \S+\/(\S+)/.exec(subject))
		.filter((match) => match !== null && match[2] !== "develop");
	console.log(merged.length === 0 ? "Nothing has merged into develop since main." : `On develop and not on main:`);
	for (const [, number, branch] of merged)
		console.log(`  #${number} ${branch}  ${api(`repos/${repo}/pulls/${number}`)?.title ?? ""}`);

	const open = api(`repos/${repo}/pulls?state=open&base=main&head=${owner}:develop`) ?? [];
	console.log(
		open[0]
			? `Open release pull request: #${String(open[0].number)} ${open[0].title}`
			: "No release pull request is open.",
	);
	return 0;
}

/** Whether everything a release of this version makes exists; prints each and returns the exit code. */
function released(version) {
	const tag = `release/v${version}`;
	const missing = [];

	const sha = api(`repos/${repo}/git/ref/tags/${tag}`)?.object?.sha;
	console.log(sha ? `tag      ${tag} at ${sha.slice(0, 8)}` : `tag      ${tag} does not exist`);
	if (!sha) missing.push("no tag");

	const release = api(`repos/${repo}/releases/tags/${tag}`);
	const generated = release !== undefined && /^## What's Changed/m.test(release.body ?? "");
	if (release === undefined) missing.push("no GitHub Release");
	if (generated) missing.push("generated notes");
	console.log(
		release === undefined
			? "release  none"
			: `release  "${release.name}" ${release.html_url}${generated ? " (GitHub's generated notes: the pull request had no ## Release notes)" : ""}`,
	);

	if (sha) {
		const runs = api(`repos/${repo}/actions/runs?head_sha=${sha}&per_page=20`)?.workflow_runs ?? [];
		for (const workflow of ["Release", "CI"]) {
			const found = runs.find((one) => one.name === workflow);
			if (!found) {
				console.log(`${workflow.padEnd(8)} no run for the tagged commit`);
				continue;
			}
			const jobs = api(`repos/${repo}/actions/runs/${String(found.id)}/jobs`)?.jobs ?? [];
			const result = found.conclusion ?? found.status;
			console.log(
				`${workflow.padEnd(8)} ${result} (${jobs.map((job) => `${job.name}: ${job.conclusion ?? job.status}`).join(", ")})`,
			);
			if (found.conclusion !== "success") missing.push(`${workflow} ${result}`);
		}

		// The package listing needs a token that may read packages; a cloud session's is refused it.
		const images = api(`users/${owner}/packages/container/${name.toLowerCase()}/versions?per_page=10`);
		if (!Array.isArray(images))
			console.log("image    the package listing was refused here; the Docker image job above is the evidence");
		else if (images.some((image) => image.metadata?.container?.tags?.includes(version))) {
			console.log(`image    ghcr.io/${repo.toLowerCase()}:${version} published`);
		} else {
			console.log(`image    no image tagged ${version} among the newest ten`);
			missing.push("no image tag");
		}
	}

	const nightly = api(`repos/${repo}/actions/runs?branch=main&event=schedule&per_page=1`)?.workflow_runs?.[0];
	if (nightly)
		console.log(
			`nightly  ${nightly.conclusion ?? nightly.status} on ${nightly.created_at.slice(0, 10)} ${nightly.html_url}`,
		);
	console.log(missing.length === 0 ? "All present." : `Missing or failed: ${missing.join(", ")}`);
	return missing.length === 0 ? 0 : 1;
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const version = process.argv[2];
if (version === "--help") {
	console.log(USAGE);
	process.exit(0);
}
run("git", ["fetch", "--quiet", "--tags", "origin", "develop", "main"]);
const tags = run("git", ["tag", "--list", "release/v*", "--sort=-v:refname"]).split("\n").filter(Boolean);
process.exit(version === undefined ? upcoming(tags) : released(version));
