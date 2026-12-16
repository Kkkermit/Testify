#!/usr/bin/env node
// Checks the built bot the way it will run: every tsconfig alias rewritten in dist/, and the loader registering
// everything from dist/ against a stub client. Run after `npm run build`. Exit 1 on any problem.
// Usage: node .claude/skills/testify-verify/scripts/dist-check.cjs
const { existsSync, readdirSync, readFileSync } = require("node:fs");
const { join, relative } = require("node:path");

const ROOT = join(__dirname, "../../../..");
const DIST = join(ROOT, "dist");
if (!existsSync(join(DIST, "core/loader.js"))) {
	console.error("No dist/core/loader.js. Run: rm -rf dist && npm run build");
	process.exit(1);
}

// tsconfig.json allows // comments, which jest.config.ts strips the same way.
const tsconfig = JSON.parse(readFileSync(join(ROOT, "tsconfig.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
const aliases = [...new Set(Object.keys(tsconfig.compilerOptions.paths).map((key) => key.replace(/\/\*$/, "")))];
const unrewritten = [];
const walk = (dir) => {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) walk(full);
		else if (entry.name.endsWith(".js")) {
			const text = readFileSync(full, "utf8");
			for (const alias of aliases) {
				if (text.includes(`require("${alias}"`) || text.includes(`require("${alias}/`)) unrewritten.push(`${relative(ROOT, full)}: ${alias}`);
			}
		}
	}
};
walk(DIST);

const { loadEverything } = require(join(DIST, "core/loader.js"));
const { Collection } = require("discord.js");
const quiet = { debug() {}, info() {}, warn() {}, error() {}, trace() {} };
const stub = {
	commands: new Collection(),
	prefixCommands: new Collection(),
	aliases: new Collection(),
	buttons: new Collection(),
	modals: new Collection(),
	selects: new Collection(),
	contextMenus: new Collection(),
	messageHandlers: [],
	on: () => stub,
	once: () => stub,
	logger: quiet,
};
const counts = loadEverything(stub);

console.log(`loaded   ${JSON.stringify(counts)}`);
console.log(`aliases  ${String(stub.aliases.size)} prefix aliases, ${String(stub.contextMenus.size)} right-click actions`);
console.log(`buttons  ${[...stub.buttons.keys()].sort().join(", ")}`);
if (unrewritten.length > 0) {
	console.log(`UNREWRITTEN ALIASES (dist/ will not start):\n  ${unrewritten.slice(0, 20).join("\n  ")}`);
	process.exit(1);
}
console.log(`aliases  none left unrewritten across ${String(aliases.length)} tsconfig aliases`);
