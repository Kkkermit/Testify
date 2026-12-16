#!/usr/bin/env node
// Prints the convention on a subject from AGENTS.md and docs/conventions/, so nothing longer has to be read.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node .claude/skills/testify-map/scripts/section.mjs [--file <markdown>] [--list] [words]

  section.mjs casino                    the best section whose heading holds every word: a file's title prints
                                        the whole file, any other heading runs to the next of its level
  section.mjs verification discipline   one section inside docs/conventions/verifying.md
  section.mjs --list                    every convention file with its title: the index
  section.mjs --list music              every heading holding "music", in every file, with its line
  section.mjs --file docs/dashboard/guide.md 19.7

Reads AGENTS.md and docs/conventions/ unless --file names another Markdown file. Matching ignores case, a file's
path counts as part of its title, and headings inside code fences are skipped. Exits 1 when nothing matches.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const CONVENTIONS = join(ROOT, "docs", "conventions");

/** AGENTS.md, then every convention file, top-level ones before the decisions and dashboard folders. */
function defaultFiles() {
	const files = [];
	const walk = (folder) => {
		const entries = readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
		for (const entry of entries) if (entry.isFile() && entry.name.endsWith(".md")) files.push(join(folder, entry.name));
		for (const entry of entries) if (entry.isDirectory()) walk(join(folder, entry.name));
	};
	walk(CONVENTIONS);
	return [join(ROOT, "AGENTS.md"), ...files].map((file) => relative(ROOT, file).replaceAll("\\", "/"));
}

/** Every heading outside a code fence, with its line index and level. */
function headingsOf(file) {
	const lines = readFileSync(join(ROOT, file), "utf8").split("\n");
	const headings = [];
	let inFence = false;
	lines.forEach((line, index) => {
		if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
		const match = !inFence && /^(#{1,4}) (.+)$/.exec(line);
		if (match) headings.push({ file, lines, index, level: match[1].length, text: match[2] });
	});
	return headings;
}

/** What a heading is matched on: its text, and for a file's title the file's path too. */
function searchText(heading) {
	return (heading.level === 1 ? `${heading.text} ${heading.file}` : heading.text).toLowerCase();
}

/** The heading's own text up to the next heading of its level or higher; a title runs to the end of the file. */
function sectionOf(heading, all) {
	const next = all.find(
		(other) => other.file === heading.file && other.index > heading.index && other.level <= heading.level,
	);
	return heading.lines
		.slice(heading.index, next?.index ?? heading.lines.length)
		.join("\n")
		.trimEnd();
}

const where = (heading) => `${heading.file}:${String(heading.index + 1)}`;

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
if (args.includes("--help")) {
	console.log(USAGE);
	process.exit(0);
}
const fileAt = args.indexOf("--file");
const files = fileAt === -1 ? defaultFiles() : [args.splice(fileAt, 2)[1]];
const listing = args.includes("--list");
const words = args
	.filter((arg) => arg !== "--list")
	.join(" ")
	.toLowerCase()
	.split(/\s+/)
	.filter(Boolean);

const headings = files.flatMap(headingsOf);
const holdsEveryWord = (heading) => words.every((word) => searchText(heading).includes(word));

if (listing || words.length === 0) {
	// With no words, the titles alone are the index; with words, every heading that holds them.
	const shown = headings.filter((heading) => (words.length === 0 ? heading.level === 1 : holdsEveryWord(heading)));
	console.log(
		shown.map((heading) => `${where(heading).padEnd(52)} ${"  ".repeat(heading.level - 1)}${heading.text}`).join("\n"),
	);
	process.exit(shown.length === 0 ? 1 : 0);
}

/** Lower ranks first: a file named for the words, then a heading that is exactly the words, then the shortest. */
function rank(heading) {
	const plain = (text) =>
		text
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, " ")
			.trim();
	const named = heading.level === 1 && heading.file.endsWith(`/${words.join("-")}.md`);
	const exact = plain(heading.text) === words.join(" ");
	return [named ? 0 : 1, exact ? 0 : 1, heading.text.length];
}

const byRank = (a, b) => {
	const [x, y] = [rank(a), rank(b)];
	return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};
const matches = headings.filter(holdsEveryWord).sort(byRank);
const [best, ...others] = matches;
if (best === undefined) {
	console.error(`No heading contains: ${words.join(" ")}. See them all with --list, or try fewer words.`);
	process.exit(1);
}

console.log(`${where(best)}\n`);
console.log(sectionOf(best, headings));
if (others.length > 0) {
	console.log(`\nAlso matching (${String(others.length)}):`);
	for (const other of others.slice(0, 8)) console.log(`  ${where(other).padEnd(52)} ${other.text}`);
}
