#!/usr/bin/env node
// Prints the file and line behind a command, alias, custom ID, right-click action, event, job, dashboard URL,
// API path, help article or feature name. Reads the source as text, so it needs no build and no .env.
// Usage: node .claude/skills/testify-map/scripts/find.mjs <query> [more words]
//   /warn create · t?bal · dad-joke · shop:buy:3:123 · "Report message" · guildMemberAdd · reminders
//   /guilds/123/levelling · /api/guilds/123/levelling/boosts · music-volume · casino
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const query = process.argv.slice(2).join(" ").trim();
if (query === "") {
	console.error("Usage: find.mjs <command | alias | custom ID | menu | event | job | URL | /api path | article | feature>");
	process.exit(2);
}

const read = (path) => readFileSync(join(ROOT, path), "utf8");
const rel = (path) => relative(ROOT, path).replaceAll("\\", "/");
const lineAt = (text, index) => text.slice(0, index).split("\n").length;
const hits = [];
const hit = (kind, file, line, note = "") => hits.push(`${kind.padEnd(9)} ${file}:${line}${note ? `  ${note}` : ""}`);

function files(dir, pattern) {
	const out = [];
	const walk = (path) => {
		for (const entry of readdirSync(path, { withFileTypes: true })) {
			const full = join(path, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (pattern.test(entry.name)) out.push(rel(full));
		}
	};
	if (existsSync(join(ROOT, dir))) walk(join(ROOT, dir));
	return out.sort();
}

/** `import { a } from "@x/y"` and `import a from "@x/y"` → identifier → repository path. */
function importsOf(text) {
	const map = new Map();
	const aliases = { "@api/": "src/api/", "@lib/": "src/lib/", "@commands/": "src/commands/", "@jobs/": "src/jobs/" };
	for (const match of text.matchAll(/^import\s+(?:type\s+)?(\{[^}]*\}|\w+)\s+from\s+"([^"]+)"/gm)) {
		let source = match[2];
		for (const [alias, path] of Object.entries(aliases)) if (source.startsWith(alias)) source = path + source.slice(alias.length);
		if (!source.startsWith("src/")) continue;
		const target = [".ts", ".tsx", "/index.ts"].map((end) => source + end).find((path) => existsSync(join(ROOT, path)));
		const names = match[1].startsWith("{") ? match[1].slice(1, -1).split(",").map((n) => n.trim().split(/\s+as\s+/).pop()) : [match[1]];
		for (const name of names) if (name) map.set(name.replace(/^type\s+/, ""), target ?? source);
	}
	return map;
}

const constants = new Map();
for (const file of files("src", /\.ts$/)) {
	for (const match of read(file).matchAll(/^(?:export )?const ([A-Z][A-Z0-9_]*) = "([^"]*)"/gm)) constants.set(match[1], match[2]);
}

// Commands and aliases.
const words = query.replace(/^\/|^[a-z]\?/i, "").split(/\s+/);
const [first, second] = words.map((word) => word.toLowerCase());
const commandFiles = files("src/commands", /\.command\.ts$/);
const commandName = (text) => {
	const match = /defineCommand\(\{\s*name: (?:"([^"]+)"|(\w+))/.exec(text);
	return match?.[1] ?? constants.get(match?.[2] ?? "");
};
/** Each `aliases: [...]` with the name it belongs to: the nearest `name:` before it, the command's or a subcommand's. */
const aliasesIn = (text) =>
	[...text.matchAll(/\baliases: \[([^\]]*)\]/g)].map((match) => {
		const names = [...text.slice(0, match.index).matchAll(/\bname: (?:"([^"]+)"|(\w+))/g)];
		const owner = names.at(-1);
		return {
			at: match.index,
			owner: owner?.[1] ?? constants.get(owner?.[2] ?? ""),
			aliases: [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]),
		};
	});
for (const file of commandFiles) {
	const text = read(file);
	const name = commandName(text);
	const folded = file.includes("/subcommands/");
	if (name === first && second === undefined) {
		hit(folded ? "folded" : "command", file, lineAt(text, text.search(/defineCommand\(\{/)) + 1, folded ? "a subcommand file; also a prefix alias" : "");
	}
	for (const block of aliasesIn(text)) {
		if (block.aliases.includes(first)) hit("alias", file, lineAt(text, block.at), block.owner === name ? `of /${name}` : `of /${name} ${block.owner}`);
	}
	if (folded) continue;
	for (const match of text.matchAll(/asSubcommand\((\w+)(?:,\s*\[([^\]]*)\])?\)/g)) {
		const sub = importsOf(text).get(match[1]);
		const subName = sub && existsSync(join(ROOT, sub)) ? commandName(read(sub)) : match[1];
		const subAliases = [...(match[2] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
		if (name === first && subName === second) hit("sub", sub ?? file, 1, `/${name} ${subName}, folded in at ${file}:${lineAt(text, match.index)}`);
		if (subAliases.includes(first)) hit("alias", file, lineAt(text, match.index), `of /${name} ${subName}`);
	}
	if (name === first && second !== undefined) {
		const index = text.search(new RegExp(`subcommands: \\[[\\s\\S]*?\\bname: "${second.replace(/[^\w-]/g, "")}"`));
		if (index !== -1) {
			const at = text.indexOf(`name: "${second}"`, text.indexOf("subcommands: ["));
			hit("sub", file, lineAt(text, at), `/${name} ${second}`);
		}
	}
}

// Buttons, by the first part of a custom ID.
const prefix = query.split(":")[0];
for (const file of files("src/buttons", /\.ts$/)) {
	const text = read(file);
	const match = /defineButton\(\{[\s\S]*?\bid: (?:"([^"]+)"|([A-Z][A-Z0-9_]*))/.exec(text);
	const id = match?.[1] ?? constants.get(match?.[2] ?? "");
	if (id === prefix) hit("button", file, lineAt(text, match.index + match[0].length), `id "${id}"${match[2] ? ` (${match[2]})` : ""}`);
}

// Right-click actions, events, message handlers and jobs.
const loose = query.toLowerCase().replace(/[\s_-]/g, "");
for (const file of files("src/menus", /\.menu\.ts$/)) {
	const text = read(file);
	const match = /\bname: "([^"]+)"/.exec(text);
	if (match && match[1].toLowerCase() === query.toLowerCase()) hit("menu", file, lineAt(text, match.index));
}
for (const file of files("src/events", /\.event\.ts$/)) {
	const text = read(file);
	const event = /\bname: Events\.(\w+)/.exec(text);
	const handler = /defineMessageHandler\(\{\s*name: "([^"]+)"/.exec(text);
	if (event && event[1].toLowerCase() === loose) hit("event", file, lineAt(text, event.index), `Events.${event[1]}`);
	if (handler && handler[1].toLowerCase().replace(/[\s_-]/g, "") === loose) hit("message", file, lineAt(text, handler.index), "message handler");
}
{
	const file = "src/events/ready/scheduleJobs.event.ts";
	const text = read(file);
	const imports = importsOf(text);
	for (const match of text.matchAll(/\b(?:every|after)\("([^"]+)",[^\n]*?(\w+)\(client/g)) {
		if (match[1] === query || match[1] === `${query}-first`) {
			hit("job", file, lineAt(text, match.index), `${match[2]} in ${imports.get(match[2]) ?? "?"}`);
		}
	}
}

// Dashboard pages, by URL, with ids in place of parameters.
const pathLike = query.startsWith("/") && !query.startsWith("/api/");
if (pathLike) {
	const file = "dashboard/src/routes.tsx";
	const text = read(file);
	const asked = query.split("?")[0].replace(/\/$/, "").split("/");
	for (const match of text.matchAll(/\{ path: "([^"]+)", element: lazily\(<(\w+)/g)) {
		const pattern = match[1].split("/");
		const fits =
			(pattern.at(-1) === "*" && asked.length >= pattern.length - 1) || pattern.length === asked.length
				? pattern.every((part, i) => part === "*" || part.startsWith(":") || part === asked[i])
				: false;
		if (!fits) continue;
		const source = new RegExp(`const ${match[2]} = page\\(async \\(\\) => import\\("@/([^"]+)"\\)`).exec(text)?.[1];
		hit("page", source ? `dashboard/src/${source}.tsx` : file, 1, `${match[1]} (${file}:${lineAt(text, match.index)})`);
	}
}

// API routes: follow app.route(...) mounts, then list the handlers under the rest of the path.
if (query.startsWith("/api/")) {
	const reached = [];
	const follow = (file, rest, depth) => {
		const text = read(file);
		const imports = importsOf(text);
		const asked = rest.split("/").filter(Boolean);
		reached.push(file);
		for (const match of text.matchAll(/\b\w+\.route\("([^"]+)",\s*(\w+)/g)) {
			const parts = match[1].split("/").filter(Boolean);
			if (!parts.every((part, i) => part.startsWith(":") || part === asked[i])) continue;
			const target = imports.get(match[2]);
			if (target && depth < 4) follow(target, `/${asked.slice(parts.length).join("/")}`, depth + 1);
		}
		for (const match of text.matchAll(/\.(get|post|put|patch|delete)\(\s*"(\/[^"]*)"/g)) {
			const parts = match[2].split("/").filter(Boolean);
			if (parts.length === asked.length && parts.every((part, i) => part.startsWith(":") || part === asked[i])) {
				hit("api", file, lineAt(text, match.index), `${match[1].toUpperCase()} ${match[2]}`);
			}
		}
	};
	follow("src/api/server.ts", query.split("?")[0], 0);
	if (!hits.some((line) => line.startsWith("api"))) {
		hit("api", reached.at(-1), 1, "the deepest mount that matches; no handler matches the rest exactly");
	}
}

// Help articles and the features that own a part.
const article = `assets/support/${query}.md`;
if (existsSync(join(ROOT, article))) hit("article", article, 1);
{
	const file = "shared/src/botFeatures.ts";
	const text = read(file);
	const start = text.indexOf("BOT_FEATURES");
	for (const match of text.slice(start).matchAll(/\n\t(\w+): \{\n\t\tlabel: "([^"]+)"[\s\S]*?\n\t\}/g)) {
		const named = match[1] === query || match[0].includes(`"${query}"`) || match[0].includes(`"${first}"`);
		if (named) hit("feature", file, lineAt(text, start + match.index + 1), `${match[1]} (${match[2]})`);
	}
}

if (hits.length === 0) {
	console.log(`Nothing named "${query}". Try a shorter name, or grep: grep -rn "${query}" src shared/src dashboard/src`);
	process.exit(1);
}
console.log([...new Set(hits)].join("\n"));
