#!/usr/bin/env node
// Finds the file and line behind anything named in Testify: a command, alias, custom ID, right-click action, event,
// job, dashboard URL, API path, help article or feature. It reads the source as text, so it needs no build and no .env.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node .claude/skills/testify-map/scripts/find.mjs <query>

  /warn create  t?bal  dad-joke    a command, a subcommand, a folded subcommand file, or whose prefix alias it is
  shop:buy:3:123                   the button handler for a custom ID's first part
  "Report message"                 a right-click action
  guildMemberAdd  afk              a gateway event, or a message handler
  reminders                        a scheduled job, by its timer name
  /guilds/123/levelling  /status   a dashboard page (ids stand in for :params)
  /api/guilds/1/members/2          every API handler that answers that path
  music-volume  casino             a help article, and the feature in shared/src/botFeatures.ts naming it

Prints one "kind  file:line  note" line per match, and exits 1 when nothing matches.
It reads how commands, buttons, menus, events, jobs, routes and API mounts are declared; when one of those changes
shape, update the finder for it below.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

// ── Reading the source ──────────────────────────────────────────────────────────────────────────────────────────────

const read = (path) => readFileSync(join(ROOT, path), "utf8");
const lineAt = (text, index) => text.slice(0, index).split("\n").length;
const quoted = (text) => [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

/** Every file under a folder whose name matches, as repository paths with forward slashes. */
function filesIn(dir, pattern) {
	const found = [];
	const walk = (path) => {
		for (const entry of readdirSync(path, { withFileTypes: true })) {
			const full = join(path, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (pattern.test(entry.name)) found.push(relative(ROOT, full).replaceAll("\\", "/"));
		}
	};
	if (existsSync(join(ROOT, dir))) walk(join(ROOT, dir));
	return found.sort();
}

/** `export const SHOP_ID = "shop"` everywhere in src, so a name written as a constant can be read as its value. */
const CONSTANTS = new Map(
	filesIn("src", /\.ts$/).flatMap((file) =>
		[...read(file).matchAll(/^(?:export )?const ([A-Z][A-Z0-9_]*) = "([^"]*)"/gm)].map((m) => [m[1], m[2]]),
	),
);

/** A `name: "x"` or `name: SOME_CONSTANT` match, as the string it stands for. */
const nameOf = (match) => match?.[1] ?? CONSTANTS.get(match?.[2] ?? "");

/** What each imported identifier in a file points at: `import { levelling } from "@api/routes/levelling"`. */
function importsOf(text) {
	const aliases = { "@api/": "src/api/", "@lib/": "src/lib/", "@commands/": "src/commands/", "@jobs/": "src/jobs/" };
	const imports = new Map();
	for (const [, names, from] of text.matchAll(/^import\s+(?:type\s+)?(\{[^}]*\}|\w+)\s+from\s+"([^"]+)"/gm)) {
		const alias = Object.keys(aliases).find((prefix) => from.startsWith(prefix));
		const source = alias ? aliases[alias] + from.slice(alias.length) : from;
		if (!source.startsWith("src/")) continue;
		const file = [".ts", ".tsx", "/index.ts"].map((end) => source + end).find((path) => existsSync(join(ROOT, path)));
		const identifiers = names.startsWith("{")
			? names
					.slice(1, -1)
					.split(",")
					.map((name) =>
						name
							.trim()
							.split(/\s+as\s+/)
							.pop()
							.replace(/^type\s+/, ""),
					)
			: [names];
		for (const identifier of identifiers) if (identifier) imports.set(identifier, file ?? source);
	}
	return imports;
}

// ── The finders: each takes the query and returns [kind, file, line, note] for every match ───────────────────────

/** Commands, subcommands and prefix aliases. `/fun dad-joke`, `t?bal` and `dad-joke` all work. */
function findCommands(query) {
	const [first, second] = query
		.replace(/^\/|^[a-z]\?/i, "")
		.toLowerCase()
		.split(/\s+/);
	const found = [];
	const commandName = (text) => nameOf(/defineCommand\(\{\s*name: (?:"([^"]+)"|(\w+))/.exec(text));

	for (const file of filesIn("src/commands", /\.command\.ts$/)) {
		const text = read(file);
		const name = commandName(text);
		const folded = file.includes("/subcommands/");
		const start = lineAt(text, text.search(/defineCommand\(\{/)) + 1;

		if (name === first && second === undefined) {
			found.push([folded ? "folded" : "command", file, start, folded ? "a subcommand file; also a prefix alias" : ""]);
		}

		// An alias belongs to the nearest `name:` before it: the command's own, or one subcommand's.
		for (const match of text.matchAll(/\baliases: \[([^\]]*)\]/g)) {
			if (!quoted(match[1]).includes(first)) continue;
			const owner = nameOf([...text.slice(0, match.index).matchAll(/\bname: (?:"([^"]+)"|(\w+))/g)].at(-1));
			found.push(["alias", file, lineAt(text, match.index), owner === name ? `of /${name}` : `of /${name} ${owner}`]);
		}
		if (folded) continue;

		// A subcommand folded in from its own file: asSubcommand(dadJoke, ["dadjoke"]).
		for (const match of text.matchAll(/asSubcommand\((\w+)(?:,\s*\[([^\]]*)\])?\)/g)) {
			const subFile = importsOf(text).get(match[1]);
			const subName = subFile && existsSync(join(ROOT, subFile)) ? commandName(read(subFile)) : match[1];
			const at = lineAt(text, match.index);
			if (name === first && subName === second)
				found.push(["sub", subFile ?? file, 1, `/${name} ${subName}, folded in at ${file}:${at}`]);
			if (quoted(match[2] ?? "").includes(first)) found.push(["alias", file, at, `of /${name} ${subName}`]);
		}

		// A subcommand written inline: subcommands: [{ name: "create", … }].
		const list = text.indexOf("subcommands: [");
		const inline = list === -1 ? -1 : text.indexOf(`name: "${second}"`, list);
		if (name === first && second !== undefined && inline !== -1)
			found.push(["sub", file, lineAt(text, inline), `/${name} ${second}`]);
	}
	return found;
}

/** Button handlers, by the first part of a custom ID (`shop` in `shop:buy:3:123`). */
function findButtons(query) {
	const prefix = query.split(":")[0];
	return filesIn("src/buttons", /\.ts$/).flatMap((file) => {
		const text = read(file);
		const match = /defineButton\(\{[\s\S]*?\bid: (?:"([^"]+)"|([A-Z][A-Z0-9_]*))/.exec(text);
		if (nameOf(match) !== prefix) return [];
		return [
			[
				"button",
				file,
				lineAt(text, match.index + match[0].length),
				`id "${prefix}"${match[2] ? ` (${match[2]})` : ""}`,
			],
		];
	});
}

/** Right-click actions, by the name Discord shows under Apps. */
function findMenus(query) {
	return filesIn("src/menus", /\.menu\.ts$/).flatMap((file) => {
		const text = read(file);
		const match = /\bname: "([^"]+)"/.exec(text);
		return match?.[1].toLowerCase() === query.toLowerCase() ? [["menu", file, lineAt(text, match.index), ""]] : [];
	});
}

/** Gateway events (`guildMemberAdd`) and message handlers (`afk`), ignoring case, spaces, - and _. */
function findEvents(query) {
	const loose = (text) => text.toLowerCase().replace(/[\s_-]/g, "");
	return filesIn("src/events", /\.event\.ts$/).flatMap((file) => {
		const text = read(file);
		const event = /\bname: Events\.(\w+)/.exec(text);
		const handler = /defineMessageHandler\(\{\s*name: "([^"]+)"/.exec(text);
		if (event && loose(event[1]) === loose(query))
			return [["event", file, lineAt(text, event.index), `Events.${event[1]}`]];
		if (handler && loose(handler[1]) === loose(query))
			return [["message", file, lineAt(text, handler.index), "message handler"]];
		return [];
	});
}

/** Scheduled jobs, by the timer name in scheduleJobs.event.ts, with the function each runs. */
function findJobs(query) {
	const file = "src/events/ready/scheduleJobs.event.ts";
	const text = read(file);
	const imports = importsOf(text);
	return [...text.matchAll(/\b(?:every|after)\("([^"]+)",[^\n]*?(\w+)\(client/g)]
		.filter(([, timer]) => timer === query || timer === `${query}-first`)
		.map((match) => ["job", file, lineAt(text, match.index), `${match[2]} in ${imports.get(match[2]) ?? "?"}`]);
}

/** Dashboard pages: the page component's file, for a URL with ids where the route has :params. */
function findPages(query) {
	if (!query.startsWith("/") || query.startsWith("/api/")) return [];
	const file = "dashboard/src/routes.tsx";
	const text = read(file);
	const asked = query.split("?")[0].replace(/\/$/, "").split("/");
	const fits = (pattern) =>
		(pattern.at(-1) === "*" ? asked.length >= pattern.length - 1 : asked.length === pattern.length) &&
		pattern.every((part, i) => part === "*" || part.startsWith(":") || part === asked[i]);

	return [...text.matchAll(/\{ path: "([^"]+)", element: lazily\(<(\w+)/g)]
		.filter(([, path]) => fits(path.split("/")))
		.map(([whole, path, component]) => {
			const lazy = new RegExp(`const ${component} = page\\(async \\(\\) => import\\("@/([^"]+)"\\)`).exec(text)?.[1];
			const where = `${path} (${file}:${lineAt(text, text.indexOf(whole))})`;
			return ["page", lazy ? `dashboard/src/${lazy}.tsx` : file, 1, where];
		});
}

/** API handlers: follows every `.route("/x", subApp)` mount from server.ts, then matches the handlers' own paths. */
function findApiRoutes(query) {
	if (!query.startsWith("/api/")) return [];
	const found = [];
	const visited = [];
	const matches = (pattern, asked, whole) =>
		(whole ? pattern.length === asked.length : pattern.length <= asked.length) &&
		pattern.every((part, i) => part.startsWith(":") || part === asked[i]);

	const follow = (file, rest, depth) => {
		const text = read(file);
		const imports = importsOf(text);
		const asked = rest.split("/").filter(Boolean);
		visited.push(file);
		for (const [, mount, subApp] of text.matchAll(/\b\w+\.route\("([^"]+)",\s*(\w+)/g)) {
			const parts = mount.split("/").filter(Boolean);
			const target = imports.get(subApp);
			if (target && depth < 4 && matches(parts, asked, false))
				follow(target, asked.slice(parts.length).join("/"), depth + 1);
		}
		for (const match of text.matchAll(/\.(get|post|put|patch|delete)\(\s*"(\/[^"]*)"/g)) {
			if (matches(match[2].split("/").filter(Boolean), asked, true)) {
				found.push(["api", file, lineAt(text, match.index), `${match[1].toUpperCase()} ${match[2]}`]);
			}
		}
	};
	follow("src/api/server.ts", query.split("?")[0], 0);
	return found.length > 0
		? found
		: [["api", visited.at(-1), 1, "the deepest mount that matches; no handler matches the rest"]];
}

/** A help article by its id, the name of its file in assets/support. */
function findArticles(query) {
	const file = `assets/support/${query}.md`;
	return existsSync(join(ROOT, file)) ? [["article", file, 1, ""]] : [];
}

/** The switchable feature that owns a part, or is called this, in shared/src/botFeatures.ts. */
function findFeatures(query) {
	const file = "shared/src/botFeatures.ts";
	const text = read(file);
	const start = text.indexOf("BOT_FEATURES");
	const command = query
		.replace(/^\/|^[a-z]\?/i, "")
		.split(/\s+/)[0]
		.toLowerCase();
	return [...text.slice(start).matchAll(/\n\t(\w+): \{\n\t\tlabel: "([^"]+)"[\s\S]*?\n\t\}/g)]
		.filter(([block, key]) => key === query || block.includes(`"${query}"`) || block.includes(`"${command}"`))
		.map((match) => ["feature", file, lineAt(text, start + match.index + 1), `${match[1]} (${match[2]})`]);
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const FINDERS = [
	findCommands,
	findButtons,
	findMenus,
	findEvents,
	findJobs,
	findPages,
	findApiRoutes,
	findArticles,
	findFeatures,
];

const query = process.argv.slice(2).join(" ").trim();
if (query === "" || query === "--help") {
	console.log(USAGE);
	process.exit(query === "" ? 2 : 0);
}

const lines = FINDERS.flatMap((finder) => finder(query)).map(
	([kind, file, line, note]) => `${kind.padEnd(8)} ${file}:${String(line)}${note ? `  ${note}` : ""}`,
);
if (lines.length === 0) {
	console.log(`Nothing named "${query}". Try a shorter name, or: grep -rn "${query}" src shared/src dashboard/src`);
	process.exit(1);
}
console.log([...new Set(lines)].join("\n"));
