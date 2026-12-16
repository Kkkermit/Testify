#!/usr/bin/env node
// Checks the built bot as it will run: every tsconfig alias rewritten in dist/, and the loader registering everything
// from dist/ against a stub client. It is docs/conventions/verifying.md's loader smoke test and alias grep in one run.
const { existsSync, readdirSync, readFileSync } = require("node:fs");
const { join, relative } = require("node:path");

const USAGE = `Usage: node .claude/skills/testify-verify/scripts/dist-check.cjs    (after: rm -rf dist && npm run build)

Prints what the loader registered (commands, buttons, menus, message handlers, events, prefix aliases) and every
button id. At 2.6.0 that was 98 commands, 53 buttons, 4 menus and 107 aliases; a count that moved without a reason is
the bug. Exits 1 when dist/ is missing or an alias was left unrewritten, which would stop dist/ from starting.`;

const ROOT = join(__dirname, "../../../..");
const DIST = join(ROOT, "dist");

/** Every tsconfig path alias, such as @core and @lib, from the one alias map the build reads. */
function aliasesOf() {
	// tsconfig.json allows // comments, which jest.config.ts strips the same way.
	const tsconfig = JSON.parse(readFileSync(join(ROOT, "tsconfig.json"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
	return [...new Set(Object.keys(tsconfig.compilerOptions.paths).map((key) => key.replace(/\/\*$/, "")))];
}

/** Each built file that still requires an alias, which Node cannot resolve at run time. */
function unrewrittenIn(dir, aliases) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) return unrewrittenIn(full, aliases);
		if (!entry.name.endsWith(".js")) return [];
		const text = readFileSync(full, "utf8");
		return aliases
			.filter((alias) => text.includes(`require("${alias}"`) || text.includes(`require("${alias}/`))
			.map((alias) => `${relative(ROOT, full)}: ${alias}`);
	});
}

/** Loads every command, button, menu and event from dist/ the way the bot does, into a client with no gateway. */
function loadFromDist() {
	const { loadEverything } = require(join(DIST, "core/loader.js"));
	const { Collection } = require("discord.js");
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
		logger: { debug() {}, info() {}, warn() {}, error() {}, trace() {} },
	};
	return { counts: loadEverything(stub), stub };
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

if (process.argv.includes("--help")) {
	console.log(USAGE);
	process.exit(0);
}
if (!existsSync(join(DIST, "core/loader.js"))) {
	console.error("No dist/core/loader.js. Run: rm -rf dist && npm run build");
	process.exit(1);
}

// Aliases first: a file that still requires one would stop the loader below with a stack trace instead.
const aliases = aliasesOf();
const unrewritten = unrewrittenIn(DIST, aliases);
if (unrewritten.length > 0) {
	console.log(`UNREWRITTEN ALIASES (dist/ will not start):\n  ${unrewritten.slice(0, 20).join("\n  ")}`);
	process.exit(1);
}
console.log(`imports  no alias left unrewritten, of ${String(aliases.length)} in tsconfig.json`);

let loaded;
try {
	loaded = loadFromDist();
} catch (error) {
	console.log(`LOADER FAILED: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
	process.exit(1);
}
console.log(`loaded   ${JSON.stringify(loaded.counts)}`);
console.log(
	`aliases  ${String(loaded.stub.aliases.size)} prefix aliases, ${String(loaded.stub.contextMenus.size)} right-click actions`,
);
console.log(`buttons  ${[...loaded.stub.buttons.keys()].sort().join(", ")}`);
