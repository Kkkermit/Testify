#!/usr/bin/env node
// Proves tests can fail: makes one change to a source file, runs the tests, always puts the file back, then runs
// them again on the real code. Exit 0 only when the change turned them red and the real code is green.
// Usage: node .claude/skills/testify-verify/scripts/prove-red.mjs <file> <find> <replace> <test path...>
//   prove-red.mjs src/lib/economy/shop.util.ts "price <= wallet" "price < wallet" tests/lib/economy/shop.test.ts
// <find> must occur exactly once in <file>. A test path under dashboard/ runs with the dashboard's Jest config.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const [file, find, replace, ...tests] = process.argv.slice(2);
if (!file || find === undefined || replace === undefined || tests.length === 0) {
	console.error("Usage: prove-red.mjs <file> <find> <replace> <test path...>");
	process.exit(2);
}

const path = join(ROOT, file);
const original = readFileSync(path, "utf8");
const count = original.split(find).length - 1;
if (count !== 1) {
	console.error(`"${find}" occurs ${String(count)} times in ${file}; give text that occurs exactly once.`);
	process.exit(2);
}

const jest = (label) => {
	const config = tests.every((test) => test.startsWith("dashboard/")) ? ["--config", "dashboard/jest.config.ts"] : [];
	const run = spawnSync(process.execPath, [join(ROOT, "node_modules/jest/bin/jest.js"), ...config, ...tests], {
		cwd: ROOT,
		encoding: "utf8",
	});
	const output = `${run.stdout}${run.stderr}`;
	const summary = /^Tests:.*$/m.exec(output)?.[0] ?? "no Tests: line (did the path match a test file?)";
	const failing = [...output.matchAll(/^\s*● (.+)$/gm)].map((m) => `    ● ${m[1]}`).slice(0, 8);
	console.log(`${label.padEnd(9)} ${summary}${failing.length ? `\n${failing.join("\n")}` : ""}`);
	return run.status === 0;
};

const restore = () => writeFileSync(path, original);
process.on("SIGINT", () => {
	restore();
	process.exit(130);
});

let mutantPassed;
try {
	writeFileSync(path, original.replace(find, replace));
	mutantPassed = jest("mutated");
} finally {
	restore();
}
const realPassed = jest("restored");

if (mutantPassed) console.log(`SURVIVED: the tests pass with "${replace}" in place of "${find}", so they do not check it.`);
else if (realPassed) console.log("Killed: the change turned the tests red, and the real code is green.");
else console.log("The real code fails these tests too, so the red run proves nothing. Fix the tests first.");
process.exit(!mutantPassed && realPassed ? 0 : 1);
