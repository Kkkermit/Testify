import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(__dirname, "../..");
const SKILLS = join(ROOT, ".claude/skills");
// Each run starts a Node process, which the Windows runner is several times slower at than Linux.
const SPAWNS_MANY = 30_000;

function run(script: string, ...args: string[]): { status: number | null; out: string } {
	const result = spawnSync(process.execPath, [join(SKILLS, script), ...args], { cwd: ROOT, encoding: "utf8" });
	return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

/** The repository paths in find.mjs's "kind  file:line  note" lines. */
const filesIn = (out: string): string[] => [...out.matchAll(/^\S+\s+(\S+):\d+/gm)].map((match) => match[1] ?? "");

/** find.mjs reads how each kind of thing is declared, so a change of shape there would leave it answering nothing. */
describe("find.mjs", () => {
	it(
		"finds an existing file for every kind of name an agent asks about",
		() => {
			const cases: [query: string, kind: string][] = [
				["/warn create", "sub"],
				["t?bal", "alias"],
				["/fun dad-joke", "sub"],
				["dad-joke", "folded"],
				["shop:buy:3:123", "button"],
				["Report message", "menu"],
				["guildMemberAdd", "event"],
				["afk", "message"],
				["reminders", "job"],
				["/guilds/123456789012345678/levelling", "page"],
				["/api/guilds/123/levelling/boosts", "api"],
				["music-volume", "article"],
				["casino", "feature"],
			];
			const wrong = cases.filter(([query, kind]) => {
				const { status, out } = run("testify-map/scripts/find.mjs", query);
				const files = filesIn(out);
				const kinds = out.split("\n").map((line) => line.split(/\s+/)[0]);
				return (
					status !== 0 ||
					!kinds.includes(kind) ||
					files.length === 0 ||
					!files.every((file) => existsSync(join(ROOT, file)))
				);
			});

			expect(wrong).toEqual([]);
		},
		SPAWNS_MANY,
	);

	it("says when nothing matches, rather than printing nothing", () => {
		const { status, out } = run("testify-map/scripts/find.mjs", "no-such-thing-anywhere");

		expect({ status, out: out.startsWith("Nothing named") }).toEqual({ status: 1, out: true });
	});
});

describe("section.mjs", () => {
	const conventions = (folder: string): string[] =>
		readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
			entry.isDirectory() ? conventions(join(folder, entry.name)) : entry.name.endsWith(".md") ? [entry.name] : [],
		);

	it("lists AGENTS.md and every convention file as the index, and prints one section from its own heading", () => {
		const files = conventions(join(ROOT, "docs", "conventions")).length + 1;
		const listed = run("testify-map/scripts/section.mjs", "--list").out.trim().split("\n").length;
		const section = run("testify-map/scripts/section.mjs", "verification", "discipline").out;

		expect({ listed, section: section.split("\n\n")[0], heading: section.includes("\n## The verification") }).toEqual({
			listed: files,
			section: expect.stringMatching(/^docs\/conventions\/verifying\.md:\d+$/),
			heading: true,
		});
	});

	/** A title that merely holds the word, "earns its comments", once beat the section actually called Comments. */
	it("prefers a file named for the words, then a heading that is exactly them, over a longer heading", () => {
		const first = (...words: string[]): string =>
			run("testify-map/scripts/section.mjs", ...words)
				.out.split("\n")[0]
				?.replace(/:\d+$/, "") ?? "";

		expect([first("comments"), first("data"), first("delete", "my", "data")]).toEqual([
			"docs/conventions/style.md",
			"docs/conventions/data.md",
			"docs/conventions/decisions/delete-my-data.md",
		]);
	});
});

describe("lock-diff.mjs", () => {
	/** npm versions add and drop libc and peer flags; a diff full of them must not read as a change to the install. */
	it("tells a version change from another npm's habits, and puts the habits back", () => {
		const dir = mkdtempSync(join(tmpdir(), "lock-diff-"));
		const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8")) as {
			packages: Record<string, Record<string, unknown>>;
		};
		const [noisy] = Object.keys(lock.packages).filter(
			(path) => path.startsWith("node_modules/") && lock.packages[path]?.version,
		);
		const [moved] = Object.keys(lock.packages).filter(
			(path) => path !== noisy && path.startsWith("node_modules/") && lock.packages[path]?.version,
		);
		const changed = structuredClone(lock);
		if (noisy && moved && changed.packages[noisy] && changed.packages[moved]) {
			changed.packages[noisy].peer = true;
			changed.packages[moved].version = "999.0.0";
		}
		const file = join(dir, "package-lock.json");
		writeFileSync(file, `${JSON.stringify(changed, null, "\t")}\n`);

		const before = run("testify-dependencies/scripts/lock-diff.mjs", "--base", "package-lock.json", "--file", file).out;
		run("testify-dependencies/scripts/lock-diff.mjs", "--base", "package-lock.json", "--file", file, "--restore-noise");
		const after = run("testify-dependencies/scripts/lock-diff.mjs", "--base", "package-lock.json", "--file", file).out;
		rmSync(dir, { recursive: true, force: true });

		expect({
			reportsVersion: before.includes(`${String(moved)} `) && before.includes("→ 999.0.0"),
			reportsNoise: before.includes("noise only (1 entries): peer on 1"),
			noiseGone: !after.includes("noise only"),
			versionKept: after.includes("→ 999.0.0"),
		}).toEqual({ reportsVersion: true, reportsNoise: true, noiseGone: true, versionKept: true });
	});
});

describe("the i18n check", () => {
	/** It mirrors the locale tests; it agreeing with them on the real dictionaries is what makes it worth running. */
	it("finds nothing wrong in dictionaries the locale tests pass", () => {
		const { status, out } = run("testify-i18n/scripts/check.mjs");

		expect({ status, out: out.trim() }).toEqual({ status: 0, out: "Every dictionary matches English." });
	});
});

describe("every script", () => {
	/** Each prints its usage, which names what it reads, without touching the network, a browser or a build. */
	it(
		"answers --help with its usage",
		() => {
			const scripts = [
				"testify-map/scripts/find.mjs",
				"testify-map/scripts/section.mjs",
				"testify-verify/scripts/ci.mjs",
				"testify-verify/scripts/prove-red.mjs",
				"testify-verify/scripts/dist-check.cjs",
				"testify-branch-and-pr/scripts/next-branch.mjs",
				"testify-dependencies/scripts/lock-diff.mjs",
				"testify-release/scripts/release-check.mjs",
				"testify-i18n/scripts/check.mjs",
				"testify-screen-check/scripts/sweep.mjs",
			];
			const silent = scripts.filter((script) => {
				const { status, out } = run(script, "--help");
				return status !== 0 || !out.startsWith("Usage: node .claude/skills/");
			});

			expect(silent).toEqual([]);
		},
		SPAWNS_MANY,
	);
});
