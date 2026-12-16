#!/usr/bin/env node
// Prints one section of AGENTS.md (or another Markdown file) instead of the whole file, or lists its headings.
// Usage: node .claude/skills/testify-map/scripts/section.mjs [--file docs/dashboard/guide.md] [--list] [words]
//   section.mjs --list            every ## and ### heading with its line
//   section.mjs --list casino     only headings containing "casino"
//   section.mjs casino takes      the first section whose heading contains every word, up to the next heading
//                                 of the same or a higher level
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const args = process.argv.slice(2);
const take = (flag) => {
	const at = args.indexOf(flag);
	if (at === -1) return undefined;
	const [value] = args.splice(at, flag === "--file" ? 2 : 1).slice(1);
	return value ?? true;
};
const file = take("--file") ?? "AGENTS.md";
const list = take("--list") !== undefined;
const words = args.join(" ").toLowerCase().split(/\s+/).filter(Boolean);

const lines = readFileSync(join(ROOT, file), "utf8").split("\n");
let fence = false;
const headings = [];
lines.forEach((line, index) => {
	if (/^\s*(```|~~~)/.test(line)) fence = !fence;
	const match = !fence && /^(#{2,4}) (.+)$/.exec(line);
	if (match) headings.push({ index, level: match[1].length, text: match[2] });
});
const matches = (heading) => words.every((word) => heading.text.toLowerCase().includes(word));

if (list || words.length === 0) {
	const shown = headings.filter((heading) => heading.level <= 3 && matches(heading));
	console.log(shown.map((h) => `${String(h.index + 1).padStart(5)}  ${"  ".repeat(h.level - 2)}${h.text}`).join("\n"));
	process.exit(shown.length === 0 ? 1 : 0);
}

const found = headings.find(matches);
if (found === undefined) {
	console.error(`No heading in ${file} contains: ${words.join(" ")}. List them with --list.`);
	process.exit(1);
}
const next = headings.find((heading) => heading.index > found.index && heading.level <= found.level);
console.log(`${file}:${found.index + 1}\n`);
console.log(lines.slice(found.index, next?.index ?? lines.length).join("\n").trimEnd());
