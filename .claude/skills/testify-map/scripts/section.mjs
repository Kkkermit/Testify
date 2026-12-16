#!/usr/bin/env node
// Prints one section of AGENTS.md (or another Markdown file) instead of the whole file, or lists its headings.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node .claude/skills/testify-map/scripts/section.mjs [--file <markdown>] [--list] [words]

  section.mjs --list                    every ## and ### heading in AGENTS.md, with its line
  section.mjs --list music              only the headings containing "music"
  section.mjs casino takes              the first section whose heading holds every word, up to the next heading
                                        of its level or higher
  section.mjs --file docs/dashboard/guide.md 19.7

Matching ignores case. Headings inside code fences are skipped. Exits 1 when no heading matches.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

/** Every ## to #### heading outside a code fence, with its line index and level. */
function headingsOf(lines) {
	const headings = [];
	let inFence = false;
	lines.forEach((line, index) => {
		if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
		const match = !inFence && /^(#{2,4}) (.+)$/.exec(line);
		if (match) headings.push({ index, level: match[1].length, text: match[2] });
	});
	return headings;
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
if (args.includes("--help")) {
	console.log(USAGE);
	process.exit(0);
}
const fileAt = args.indexOf("--file");
const file = fileAt === -1 ? "AGENTS.md" : args.splice(fileAt, 2)[1];
const listing = args.includes("--list");
const words = args
	.filter((arg) => arg !== "--list")
	.join(" ")
	.toLowerCase()
	.split(/\s+/)
	.filter(Boolean);

const lines = readFileSync(join(ROOT, file), "utf8").split("\n");
const headings = headingsOf(lines);
const holdsEveryWord = (heading) => words.every((word) => heading.text.toLowerCase().includes(word));

if (listing || words.length === 0) {
	const shown = headings.filter((heading) => heading.level <= 3 && holdsEveryWord(heading));
	console.log(
		shown
			.map(({ index, level, text }) => `${String(index + 1).padStart(5)}  ${"  ".repeat(level - 2)}${text}`)
			.join("\n"),
	);
	process.exit(shown.length === 0 ? 1 : 0);
}

const found = headings.find(holdsEveryWord);
if (found === undefined) {
	console.error(`No heading in ${file} contains: ${words.join(" ")}. List them with --list.`);
	process.exit(1);
}
const next = headings.find((heading) => heading.index > found.index && heading.level <= found.level);
console.log(`${file}:${String(found.index + 1)}\n`);
console.log(
	lines
		.slice(found.index, next?.index ?? lines.length)
		.join("\n")
		.trimEnd(),
);
