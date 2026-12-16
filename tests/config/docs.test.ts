import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");

/** The README is the front page; the detail lives in docs/, where it once all sat in a 58 KB README. */
const README_BUDGET_BYTES = 12_000;

const read = (path: string): string => readFileSync(path, "utf8");

function markdownIn(folder: string): string[] {
	return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const path = join(folder, entry.name);
		if (entry.isDirectory()) return markdownIn(path);
		return entry.name.endsWith(".md") ? [path] : [];
	});
}

/** GitHub's anchors: lower case, punctuation dropped, spaces as hyphens, a repeat numbered from 1. */
function anchorsOf(markdown: string): Set<string> {
	const anchors = new Set<string>();
	const seen = new Map<string, number>();
	let inFence = false;
	for (const line of markdown.split("\n")) {
		if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
		const heading = !inFence && /^#{1,6} (.+?)\s*$/.exec(line);
		if (!heading) continue;
		const base = (heading[1] ?? "")
			.toLowerCase()
			.replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
			.replace(/\s/g, "-");
		const count = seen.get(base) ?? 0;
		anchors.add(count === 0 ? base : `${base}-${String(count)}`);
		seen.set(base, count + 1);
	}
	return anchors;
}

/** Every relative link and image outside code, in Markdown or an HTML attribute, as a path and an anchor. */
function linksIn(markdown: string): { path: string; anchor: string }[] {
	const prose = markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
	const hrefs = [
		...[...prose.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? ""),
		...[...prose.matchAll(/\b(?:href|src|srcset)="([^"]+)"/g)].map((match) => match[1] ?? ""),
		...[...prose.matchAll(/^\[[^\]]+\]:\s*(\S+)/gm)].map((match) => match[1] ?? ""),
	];
	return hrefs
		.filter((href) => href !== "" && !/^[a-z][a-z0-9+.-]*:/i.test(href))
		.map((href) => {
			const [path = "", anchor = ""] = href.split("#", 2);
			return { path, anchor: decodeURIComponent(anchor) };
		});
}

const files = [
	"AGENTS.md",
	"CLAUDE.md",
	"README.md",
	".claude/skills/README.md",
	...readdirSync(join(ROOT, ".claude", "skills"))
		.filter((name) => name.startsWith("testify-"))
		.map((name) => `.claude/skills/${name}/SKILL.md`),
	...markdownIn(join(ROOT, "docs"))
		.map((file) => relative(ROOT, file).replaceAll("\\", "/"))
		.filter((file) => !file.startsWith("docs/wiki/")),
].map((file) => join(ROOT, file));

describe("the docs", () => {
	it("keep the README short enough to read as a front page", () => {
		expect(statSync(join(ROOT, "README.md")).size).toBeLessThanOrEqual(README_BUDGET_BYTES);
	});

	/** A moved file or a renamed heading would otherwise leave a link that opens nothing, or the right page at the top. */
	it("link only to files and headings that exist", () => {
		const broken = files.flatMap((file) =>
			linksIn(read(file)).flatMap(({ path, anchor }) => {
				const target = path === "" ? file : resolve(dirname(file), decodeURIComponent(path));
				const where = `${relative(ROOT, file)} → ${path}${anchor === "" ? "" : `#${anchor}`}`;
				if (!existsSync(target)) return [`${where}: no such file`];
				if (anchor === "" || !target.endsWith(".md")) return [];
				return anchorsOf(read(target)).has(anchor) ? [] : [`${where}: no such heading`];
			}),
		);

		expect(broken).toEqual([]);
	});
});
