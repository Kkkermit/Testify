import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/** What the Prepare release workflow runs: checks the version, bumps it, names the branch and drafts both pull requests. */

const ROOT = resolve(__dirname, "..");

const MANIFESTS = ["package.json", "dashboard/package.json", "shared/package.json"] as const;
const LOCKFILE = "package-lock.json";
const TEMPLATE = ".github/ISSUE_TEMPLATE/bug_report.yml";
/** The lockfile's root entry and its two workspaces each carry the version. */
const WORKSPACES = ["", "dashboard", "shared"] as const;

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

export interface MergedPull {
	number: number;
	title: string;
	/** The pull request's head branch, which says what kind of change it is. */
	branch: string;
}

function parts(version: string): number[] {
	return (VERSION.exec(version) ?? []).slice(1).map(Number);
}

function newer(next: string, current: string): boolean {
	const [a, b] = [parts(next), parts(current)];
	for (let index = 0; index < 3; index += 1) {
		if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
	}
	return false;
}

export function versionProblem(next: string, current: string, tags: readonly string[]): string | null {
	if (!VERSION.test(next)) return `${next} is not a version like 2.6.1.`;
	if (!newer(next, current)) return `${next} is not newer than ${current}, the version develop is at.`;
	if (tags.includes(`release/v${next}`)) return `release/v${next} is already tagged.`;
	return null;
}

// Every file here round-trips through JSON.stringify with tabs byte for byte, so editing it as data changes one line.
export function withManifestVersion(text: string, version: string): string {
	const manifest = JSON.parse(text) as { version?: string };
	manifest.version = version;
	return `${JSON.stringify(manifest, null, "\t")}\n`;
}

export function withLockVersion(text: string, version: string): string {
	const lock = JSON.parse(text) as { version?: string; packages?: Record<string, { version?: string } | undefined> };
	lock.version = version;
	for (const workspace of WORKSPACES) {
		const entry = lock.packages?.[workspace];
		if (entry === undefined) throw new Error(`${LOCKFILE} has no "${workspace}" entry to bump.`);
		entry.version = version;
	}
	return `${JSON.stringify(lock, null, "\t")}\n`;
}

export function withTemplateVersion(text: string, version: string): string {
	const field = /(id: version\n(?:[ \t]+.*\n)*?[ \t]+placeholder: )\S+/;
	if (!field.test(text)) throw new Error(`${TEMPLATE} has no version placeholder to bump.`);
	return text.replace(field, (_match, before: string) => `${before}${version}`);
}

/** One past the highest number the type has used, counting pull requests too, since a merged branch is deleted. */
export function nextBranch(names: readonly string[], type = "chore"): string {
	const pattern = new RegExp(`^(?:refs/heads/)?testify/${type}-(\\d+)$`);
	const used = names.map((name) => Number(pattern.exec(name.trim())?.[1] ?? 0));
	return `testify/${type}-${String(Math.max(0, ...used) + 1).padStart(2, "0")}`;
}

const SECTIONS = [
	{ kind: "feature", heading: "✨ Features" },
	{ kind: "bugfix", heading: "🐛 Fixes" },
	{ kind: "docs", heading: "📖 Documentation" },
	{ kind: "chore", heading: "🔧 Maintenance" },
] as const;

function kindOf(branch: string): (typeof SECTIONS)[number]["kind"] {
	const kind = /^testify\/(feature|bugfix|docs)-/.exec(branch)?.[1];
	return kind === "feature" || kind === "bugfix" || kind === "docs" ? kind : "chore";
}

/** Every pull request but an earlier release, which is `develop` merged into `main`, and an earlier version bump. */
function shipped(pulls: readonly MergedPull[]): MergedPull[] {
	return pulls
		.filter((pull) => pull.branch !== "develop" && !pull.title.startsWith("Bump the version to "))
		.sort((a, b) => a.number - b.number);
}

export function releaseBody(input: {
	version: string;
	previous: string;
	bump: number;
	pulls: readonly MergedPull[];
	repository: string;
}): string {
	const { version, previous, bump, repository } = input;
	const pulls = shipped(input.pulls);
	const image = `ghcr.io/${repository.toLowerCase()}`;
	const sections = SECTIONS.flatMap(({ kind, heading }) => {
		const entries = pulls.filter((pull) => kindOf(pull.branch) === kind);
		return entries.length === 0
			? []
			: [`### ${heading}`, "", ...entries.map((pull) => `- ${pull.title} (#${String(pull.number)})`), ""];
	});

	return [
		`# Testify v${version}`,
		"",
		"> [!IMPORTANT]",
		`> **Merge #${String(bump)} (the version bump) into \`develop\` first.** Until it merges, this pull request still reads`,
		`> ${previous}, which is already tagged, so merging it would release nothing.`,
		"",
		"## What this changes",
		"",
		`Ships these pull requests as version ${version}:`,
		"",
		...(pulls.length === 0
			? ["- Nothing merged into `develop` yet."]
			: pulls.map((pull) => `- #${String(pull.number)}`)),
		`- #${String(bump)}: the version bump.`,
		"",
		"## Release notes",
		"",
		`### Testify v${version}`,
		"",
		"<!-- A draft from the merged pull requests' titles. Before merging, rewrite it for the people who run the bot:",
		"what changed for them, what to do before upgrading, and what was checked. This section, up to the next level-two",
		"heading, becomes the GitHub Release. -->",
		"",
		"### ⚠️ Before you upgrade",
		"",
		`- **Pull \`${image}:${version}\`, rebuild the image, or run \`npm ci\` and \`npm run build\`.**`,
		"",
		...sections,
		`**Full changelog:** https://github.com/${repository}/compare/release/v${previous}...release/v${version}`,
		"",
		"## Why",
		"",
		"<!-- Why this version now, and why a major, minor or patch: name the change that decides it. -->",
		"",
		"## How to verify",
		"",
		"Before merging:",
		"",
		`- #${String(bump)} is merged, and \`develop\` reads ${version}.`,
		"- The release notes above are rewritten from the draft.",
		"- CI, the dependency audit included, and the `Docker image` check finish green on this pull request.",
		"",
		"After merging:",
		"",
		`- **Actions → Release** is green, and **Releases** shows \`v${version} Testify\` with the notes above.`,
		`- \`${image}\` has \`${version}\` and \`latest\`.`,
		"- The next nightly on `main` passes.",
		"",
		"## Checklist",
		"",
		"- [x] This is the release pull request from `develop` into `main`.",
		`- [ ] The version bump, #${String(bump)}, is merged.`,
		"- [ ] `npm run check`, `npm run build` and `npm run audit` pass on `develop`.",
		"- [ ] Every new variable, command, intent or collection, and any migration, is under **Before you upgrade**.",
		"- [ ] `docs/commands.md` is regenerated if a command changed.",
		"- [ ] The release notes are rewritten from the draft and reflect the final merged changes.",
		"",
	].join("\n");
}

export function bumpBody(input: { version: string; previous: string }): string {
	const { version, previous } = input;
	return [
		"## What this changes",
		"",
		`- **Version:** ${previous} → ${version} in the five files every release bumps: the three package manifests, the`,
		"  four version fields in `package-lock.json` and the version placeholder in the bug report template.",
		"- **History:** merges `main` into `develop`, so the release pull request starts from a shared history.",
		"",
		"## Why",
		"",
		`A push to \`main\` releases only a version that isn't tagged yet, and \`release/v${previous}\` already exists. This`,
		`bump has to merge before the ${version} release pull request.`,
		"",
		"## How to verify",
		"",
		`- \`git grep -n "${previous.replaceAll(".", "\\.")}"\` outside Markdown finds nothing.`,
		"- CI, started on this branch by the Prepare release workflow, finishes green.",
		"",
		"## Checklist",
		"",
		"- [x] The branch is cut from `develop`, and this pull request targets `develop`",
		"- [x] Only the version changed, in the five files and nowhere else",
		"- [ ] CI passes on this branch",
		"",
		"Opened by the **Prepare release** workflow.",
		"",
	].join("\n");
}

function readStdin(): string {
	try {
		return readFileSync(0, "utf8");
	} catch {
		return "";
	}
}

function currentVersion(): string {
	return (JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as { version: string }).version;
}

function bumpFiles(version: string): void {
	for (const path of MANIFESTS) {
		const file = resolve(ROOT, path);
		writeFileSync(file, withManifestVersion(readFileSync(file, "utf8"), version));
	}
	const lock = resolve(ROOT, LOCKFILE);
	writeFileSync(lock, withLockVersion(readFileSync(lock, "utf8"), version));
	const template = resolve(ROOT, TEMPLATE);
	writeFileSync(template, withTemplateVersion(readFileSync(template, "utf8"), version));
}

const USAGE = [
	"Usage:",
	"  release.ts check <version>     refuses a version that is not newer than develop's or already tagged (tags on stdin)",
	"  release.ts bump <version>      writes the version into the five files a release bumps",
	"  release.ts branch              prints the next testify/chore-NN branch (branch and pull request names on stdin)",
	"  release.ts bump-body <version> <previous>",
	"  release.ts release-body <version> <previous> <bump PR> <owner/repo>   (merged pull requests as JSON on stdin)",
].join("\n");

function main(): void {
	const [command, ...args] = process.argv.slice(2);

	switch (command ?? "") {
		case "check": {
			const problem = versionProblem(args[0] ?? "", currentVersion(), readStdin().split("\n"));
			if (problem !== null) {
				console.error(problem);
				process.exitCode = 1;
			}
			return;
		}
		case "bump": {
			const problem = versionProblem(args[0] ?? "", currentVersion(), []);
			if (problem !== null) {
				console.error(problem);
				process.exitCode = 1;
				return;
			}
			bumpFiles(args[0] ?? "");
			console.log(`Bumped ${currentVersion()} into the manifests, the lockfile and the bug report template.`);
			return;
		}
		case "branch":
			console.log(nextBranch(readStdin().split("\n")));
			return;
		case "bump-body":
			console.log(bumpBody({ version: args[0] ?? "", previous: args[1] ?? "" }));
			return;
		case "release-body":
			console.log(
				releaseBody({
					version: args[0] ?? "",
					previous: args[1] ?? "",
					bump: Number(args[2]),
					repository: args[3] ?? "",
					pulls: JSON.parse(readStdin() || "[]") as MergedPull[],
				}),
			);
			return;
		default:
			console.error(USAGE);
			process.exitCode = 1;
	}
}

if (require.main === module) main();
