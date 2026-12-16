#!/usr/bin/env node
// Sorts a package-lock.json change into what moved and what is only another npm's habits (libc, peer and similar
// flags on an otherwise identical entry), and can put the habits back so the diff is only the change meant.
// Usage: node .claude/skills/testify-dependencies/scripts/lock-diff.mjs [--base <git ref or file>] [--file <lock>]
//        [--restore-noise]
//   Defaults: --base HEAD, --file package-lock.json. --restore-noise rewrites --file with the base's copy of every
//   entry whose only differences are noise; additions, removals and version changes are left for you to judge.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const args = process.argv.slice(2);
const option = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const base = option("--base", "HEAD");
const file = option("--file", "package-lock.json");
const restore = args.includes("--restore-noise");
// Fields npm versions add or drop on their own; a difference only in these is not a change to the install.
const NOISE = new Set(["libc", "peer", "devOptional", "dev", "optional", "license", "funding", "engines", "deprecated"]);

const readBase = () => {
	if (existsSync(resolve(ROOT, base))) return readFileSync(resolve(ROOT, base), "utf8");
	try {
		const options = { cwd: ROOT, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] };
		return execFileSync("git", ["show", `${base}:package-lock.json`], options);
	} catch {
		console.error(`No package-lock.json at ${base}: give a git ref (HEAD, origin/develop, a tag) or a file.`);
		process.exit(2);
	}
};
const before = JSON.parse(readBase());
const after = JSON.parse(readFileSync(resolve(ROOT, file), "utf8"));
const was = before.packages ?? {};
const now = after.packages ?? {};

const name = (path) => path.replace(/^.*node_modules\//, "") || "(root)";
const at = (path, entry) => `${path || "(root)"}${entry?.version ? `@${entry.version}` : ""}`;
const added = Object.keys(now).filter((path) => !(path in was));
const removed = Object.keys(was).filter((path) => !(path in now));
const changed = [];
const noise = [];
for (const path of Object.keys(now)) {
	if (!(path in was)) continue;
	const keys = new Set([...Object.keys(was[path]), ...Object.keys(now[path])]);
	const differing = [...keys].filter((key) => JSON.stringify(was[path][key]) !== JSON.stringify(now[path][key]));
	if (differing.length === 0) continue;
	if (differing.every((key) => NOISE.has(key))) noise.push({ path, differing });
	else changed.push({ path, differing });
}

const show = (title, rows) => {
	if (rows.length === 0) return;
	console.log(`${title} (${String(rows.length)})`);
	for (const row of rows.slice(0, 40)) console.log(`  ${row}`);
	if (rows.length > 40) console.log(`  … ${String(rows.length - 40)} more`);
};
show("added", added.map((path) => at(path, now[path])));
show("removed", removed.map((path) => at(path, was[path])));
show(
	"changed",
	changed.map(({ path, differing }) =>
		was[path].version !== now[path].version
			? `${path || "(root)"} ${String(was[path].version)} → ${String(now[path].version)}`
			: `${path || "(root)"} ${differing.join(", ")}`,
	),
);
const byKey = {};
for (const { differing } of noise) for (const key of differing) byKey[key] = (byKey[key] ?? 0) + 1;
if (noise.length) console.log(`noise only (${String(noise.length)} entries): ${Object.entries(byKey).map(([key, n]) => `${key} on ${String(n)}`).join(", ")}`);
if (added.length + removed.length + changed.length + noise.length === 0) console.log(`No package differs from ${base}.`);

if (restore && noise.length > 0) {
	// Rebuild in the order the new file has, so only the restored entries' content changes.
	for (const { path } of noise) now[path] = was[path];
	after.packages = now;
	writeFileSync(resolve(ROOT, file), `${JSON.stringify(after, null, "\t")}\n`);
	console.log(`Put back the base's copy of ${String(noise.length)} entries. Removed entries were not touched: ${removed.length ? `if ${removed.map(name).slice(0, 5).join(", ")} should stay, take them from ${base} by hand` : "there are none"}.`);
}
