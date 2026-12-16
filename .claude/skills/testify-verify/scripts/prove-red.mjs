#!/usr/bin/env node
// Proves tests can fail: makes one change to a source file, runs the tests, always puts the file back, then runs them
// again on the real code. A test that still passes with the change in place does not check what was changed.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node .claude/skills/testify-verify/scripts/prove-red.mjs <file> <find> <replace> <test path...>

  prove-red.mjs scripts/release.ts '.padStart(2, "0")' '.padStart(1, "0")' tests/scripts/release.test.ts

<find> must occur exactly once in <file>. Test paths under dashboard/ run with the dashboard's Jest config.
Exits 0 when the change turned the tests red and the real code is green ("Killed"), 1 when the tests still passed
("SURVIVED") or the real code fails too, 2 on a usage error.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const JEST = join(ROOT, "node_modules/jest/bin/jest.js");

/** Runs the tests, prints their summary line and up to eight failing names, and says whether they passed. */
function runTests(label, tests) {
	const config = tests.every((test) => test.startsWith("dashboard/")) ? ["--config", "dashboard/jest.config.ts"] : [];
	const run = spawnSync(process.execPath, [JEST, ...config, ...tests], { cwd: ROOT, encoding: "utf8" });
	const output = `${run.stdout}${run.stderr}`;
	const summary = /^Tests:.*$/m.exec(output)?.[0] ?? "no Tests: line (did a path match a test file?)";
	const failing = [...output.matchAll(/^\s*● (.+)$/gm)].slice(0, 8).map((match) => `    ● ${match[1]}`);
	console.log([`${label.padEnd(9)} ${summary}`, ...failing].join("\n"));
	return run.status === 0;
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const [file, find, replace, ...tests] = process.argv.slice(2);
if (file === "--help" || replace === undefined || tests.length === 0) {
	console.log(USAGE);
	process.exit(file === "--help" ? 0 : 2);
}

const path = join(ROOT, file);
const original = readFileSync(path, "utf8");
const count = original.split(find).length - 1;
if (count !== 1) {
	console.error(`"${find}" occurs ${String(count)} times in ${file}; give text that occurs exactly once.`);
	process.exit(2);
}

const restore = () => writeFileSync(path, original);
process.on("SIGINT", () => {
	restore();
	process.exit(130);
});

let mutantPassed;
try {
	writeFileSync(path, original.replace(find, replace));
	mutantPassed = runTests("mutated", tests);
} finally {
	restore();
}
const realPassed = runTests("restored", tests);

if (mutantPassed)
	console.log(`SURVIVED: the tests pass with "${replace}" in place of "${find}", so they do not check it.`);
else if (realPassed) console.log("Killed: the change turned the tests red, and the real code is green.");
else console.log("The real code fails these tests too, so the red run proves nothing. Fix the tests first.");
process.exit(!mutantPassed && realPassed ? 0 : 1);
