#!/usr/bin/env node
// Sorts a package-lock.json change into what actually moved and what is only another npm version's habits (libc,
// peer and similar flags on an otherwise identical entry), and can put the habits back so the diff is the change meant.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node .claude/skills/testify-dependencies/scripts/lock-diff.mjs [--base <ref | file>] [--file <lock>]
                                                                     [--restore-noise]

  lock-diff.mjs                     the working lockfile against HEAD's
  lock-diff.mjs --base origin/develop
  lock-diff.mjs --restore-noise     rewrites the lockfile with the base's copy of every entry that differs only in
                                    noise; additions, removals and version changes are left for you to judge

Prints the packages added, removed and changed (with old → new versions), then a count of the noise-only entries.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
// Fields npm versions add or drop on their own. A difference only in these changes nothing that is installed.
const NOISE = new Set([
	"libc",
	"peer",
	"devOptional",
	"dev",
	"optional",
	"license",
	"funding",
	"engines",
	"deprecated",
]);
const SHOWN = 40;

/** The base lockfile, from a file path or from a git ref. */
function readBase(base) {
	if (existsSync(resolve(ROOT, base))) return readFileSync(resolve(ROOT, base), "utf8");
	try {
		const options = { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] };
		return execFileSync("git", ["show", `${base}:package-lock.json`], options);
	} catch {
		console.error(`No package-lock.json at ${base}: give a git ref (HEAD, origin/develop, a tag) or a file.`);
		process.exit(2);
	}
}

/** Every package path that was added, removed, changed, or changed only in noise. */
function compare(was, now) {
	const added = Object.keys(now).filter((path) => !(path in was));
	const removed = Object.keys(was).filter((path) => !(path in now));
	const changed = [];
	const noise = [];
	for (const path of Object.keys(now).filter((one) => one in was)) {
		const keys = new Set([...Object.keys(was[path]), ...Object.keys(now[path])]);
		const differing = [...keys].filter((key) => JSON.stringify(was[path][key]) !== JSON.stringify(now[path][key]));
		if (differing.length === 0) continue;
		(differing.every((key) => NOISE.has(key)) ? noise : changed).push({ path, differing });
	}
	return { added, removed, changed, noise };
}

function list(title, rows) {
	if (rows.length === 0) return;
	console.log(`${title} (${String(rows.length)})`);
	for (const row of rows.slice(0, SHOWN)) console.log(`  ${row}`);
	if (rows.length > SHOWN) console.log(`  … ${String(rows.length - SHOWN)} more`);
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
if (args.includes("--help")) {
	console.log(USAGE);
	process.exit(0);
}
const option = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const base = option("--base", "HEAD");
const file = option("--file", "package-lock.json");

const before = JSON.parse(readBase(base));
const after = JSON.parse(readFileSync(resolve(ROOT, file), "utf8"));
const was = before.packages ?? {};
const now = after.packages ?? {};
const { added, removed, changed, noise } = compare(was, now);

const label = (path, entry) => `${path || "(root)"}${entry?.version ? `@${entry.version}` : ""}`;
list(
	"added",
	added.map((path) => label(path, now[path])),
);
list(
	"removed",
	removed.map((path) => label(path, was[path])),
);
list(
	"changed",
	changed.map(({ path, differing }) =>
		was[path].version === now[path].version
			? `${path || "(root)"} ${differing.join(", ")}`
			: `${path || "(root)"} ${String(was[path].version)} → ${String(now[path].version)}`,
	),
);
if (noise.length > 0) {
	const byKey = {};
	for (const { differing } of noise) for (const key of differing) byKey[key] = (byKey[key] ?? 0) + 1;
	const counts = Object.entries(byKey).map(([key, count]) => `${key} on ${String(count)}`);
	console.log(`noise only (${String(noise.length)} entries): ${counts.join(", ")}`);
}
if (added.length + removed.length + changed.length + noise.length === 0)
	console.log(`No package differs from ${base}.`);

if (args.includes("--restore-noise") && noise.length > 0) {
	for (const { path } of noise) now[path] = was[path];
	writeFileSync(resolve(ROOT, file), `${JSON.stringify({ ...after, packages: now }, null, "\t")}\n`);
	const names = [...new Set(removed.map((path) => path.replace(/^.*node_modules\//, "")))].slice(0, 5);
	const left =
		removed.length > 0 ? `if ${names.join(", ")} should stay, take them from ${base} by hand` : "there are none";
	console.log(`Put back the base's copy of ${String(noise.length)} entries. Removals were not touched: ${left}.`);
}
