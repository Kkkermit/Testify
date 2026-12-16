import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	bumpBody,
	type MergedPull,
	nextBranch,
	releaseBody,
	versionProblem,
	withLockVersion,
	withManifestVersion,
	withTemplateVersion,
} from "../../scripts/release";

const ROOT = resolve(__dirname, "../..");
const read = (path: string): string => readFileSync(resolve(ROOT, path), "utf8");

/** The lines two texts differ on, numbered, so a bump that touched anything but the version shows it. */
function changedLines(before: string, after: string): string[] {
	const was = before.split("\n");
	return after.split("\n").flatMap((line, index) => (line === was[index] ? [] : [`${String(index + 1)}: ${line}`]));
}

/** Where a line sits in a file, so the expectation names the line the version is on rather than a guess. */
function lineOf(text: string, line: string): number {
	return text.split("\n").indexOf(line) + 1;
}

describe("bumping the version", () => {
	/** Each release bumped five files by hand, and a missed one shipped the old version in a manifest. */
	it("changes only the version in each manifest, the lockfile's four entries and the bug report", () => {
		const manifests = ["package.json", "dashboard/package.json", "shared/package.json"].map((path) => {
			const before = read(path);
			return changedLines(before, withManifestVersion(before, "9.8.7"));
		});
		const lock = read("package-lock.json");
		const template = read(".github/ISSUE_TEMPLATE/bug_report.yml");

		const field = lineOf(template, "    id: version");

		expect({
			manifests: manifests.map((lines) => lines.map((line) => line.replace(/^\d+: /, ""))),
			lock: changedLines(lock, withLockVersion(lock, "9.8.7")).map((line) => line.replace(/^\d+: /, "")),
			template: changedLines(template, withTemplateVersion(template, "9.8.7")),
		}).toEqual({
			manifests: [['\t"version": "9.8.7",'], ['\t"version": "9.8.7",'], ['\t"version": "9.8.7",']],
			lock: [
				'\t"version": "9.8.7",',
				'\t\t\t"version": "9.8.7",',
				'\t\t\t"version": "9.8.7",',
				'\t\t\t"version": "9.8.7",',
			],
			template: [`${String(field + 3)}:       placeholder: 9.8.7`],
		});
	});

	it("refuses a lockfile or template that no longer has the field it writes", () => {
		expect(() => withLockVersion('{"version":"1.0.0","packages":{"":{}}}', "1.0.1")).toThrow("dashboard");
		expect(() => withTemplateVersion("body:\n  - type: textarea\n", "1.0.1")).toThrow("placeholder");
	});
});

describe("the version asked for", () => {
	it("is refused unless it is a plain version, newer than develop's and not yet tagged", () => {
		const rows: [string, string | null][] = [
			["2.6.1", null],
			["2.7.0", null],
			["3.0.0", null],
			["2.6", "2.6 is not a version like 2.6.1."],
			["v2.6.1", "v2.6.1 is not a version like 2.6.1."],
			["2.6.1; rm -rf /", "2.6.1; rm -rf / is not a version like 2.6.1."],
			["2.6.0", "2.6.0 is not newer than 2.6.0, the version develop is at."],
			["2.5.9", "2.5.9 is not newer than 2.6.0, the version develop is at."],
			["2.10.0", null],
			["2.6.2", "release/v2.6.2 is already tagged."],
		];

		const wrong = rows.filter(([asked, expected]) => versionProblem(asked, "2.6.0", ["release/v2.6.2"]) !== expected);
		expect(wrong).toEqual([]);
	});
});

describe("the branch name", () => {
	/** A merged branch is deleted, so the pull requests count too, or a number would be used twice. */
	it("is one past the highest chore number any branch or pull request used", () => {
		expect(
			nextBranch([
				"testify/chore-09",
				"refs/heads/testify/chore-51",
				"testify/feature-80",
				"testify/chore-7",
				"develop",
			]),
		).toBe("testify/chore-52");
		expect(nextBranch(["main"])).toBe("testify/chore-01");
		expect(nextBranch(["testify/chore-99"])).toBe("testify/chore-100");
	});
});

const PULLS: MergedPull[] = [
	{ number: 259, title: "Fix what a round of breaking the bot turned up", branch: "testify/bugfix-15" },
	{ number: 257, title: "Upgrade to Mongoose 9", branch: "testify/chore-49" },
	{ number: 263, title: "Add voice XP", branch: "testify/feature-31" },
	{ number: 264, title: "Explain the release flow", branch: "testify/docs-04" },
	{ number: 262, title: "Release v2.6.0", branch: "develop" },
	{ number: 261, title: "Bump the version to 2.6.0", branch: "testify/chore-51" },
	{ number: 265, title: "Bump an action", branch: "dependabot/github_actions/x" },
];

describe("the release pull request", () => {
	const body = releaseBody({
		version: "2.7.0",
		previous: "2.6.0",
		bump: 270,
		pulls: PULLS,
		repository: "Kkkermit/Testify",
	});

	/** The Release workflow publishes exactly this section, up to the next level-two heading. */
	it("has the release notes section the Release workflow publishes, sorted by kind", () => {
		const notes = body.slice(body.indexOf("## Release notes"), body.indexOf("\n## ", body.indexOf("## Release notes")));

		expect(notes.match(/^### .+$/gm)).toEqual([
			"### Testify v2.7.0",
			"### ⚠️ Before you upgrade",
			"### ✨ Features",
			"### 🐛 Fixes",
			"### 📖 Documentation",
			"### 🔧 Maintenance",
		]);
		expect(notes).toContain("- Add voice XP (#263)");
		expect(notes).toContain("- Bump an action (#265)");
		expect(notes).toContain("ghcr.io/kkkermit/testify:2.7.0");
		expect(notes).toContain("https://github.com/Kkkermit/Testify/compare/release/v2.6.0...release/v2.7.0");
	});

	it("leaves out an earlier release and its bump, names the bump to merge first and leaves out empty sections", () => {
		expect(body).not.toContain("#262");
		expect(body).not.toContain("#261");
		expect(body).toContain("Merge #270 (the version bump) into `develop` first.");
		expect(releaseBody({ version: "2.7.0", previous: "2.6.0", bump: 270, pulls: [], repository: "a/b" })).not.toContain(
			"### ✨ Features",
		);
	});
});

describe("the bump pull request", () => {
	it("names both versions and why it has to merge before the release", () => {
		const body = bumpBody({ version: "2.7.0", previous: "2.6.0" });

		expect(body).toContain("2.6.0 → 2.7.0");
		expect(body).toContain("`release/v2.6.0` already exists");
	});

	/** Dependencies share version numbers with Testify, so searching the tree for the old version always found some. */
	it("checks the bump by its diff, not by searching for the old version", () => {
		const body = bumpBody({ version: "2.7.0", previous: "2.6.0" });

		expect({ diff: body.includes("git diff --stat origin/develop...HEAD"), grep: body.includes("git grep") }).toEqual({
			diff: true,
			grep: false,
		});
	});
});
