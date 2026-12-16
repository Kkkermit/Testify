import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const CONVENTIONS = join(ROOT, "docs", "conventions");

/** Every coding agent loads AGENTS.md whole, so its size is paid on every request of every session. */
const AGENTS_BUDGET_BYTES = 16_000;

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

/** Every relative link outside a code span or fence, as the path it names and its anchor. */
function linksIn(markdown: string): { path: string; anchor: string }[] {
	const prose = markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
	return [...prose.matchAll(/\]\(([^)\s]+)\)/g)]
		.map((match) => match[1] ?? "")
		.filter((href) => !/^[a-z][a-z0-9+.-]*:/i.test(href))
		.map((href) => {
			const [path = "", anchor = ""] = href.split("#", 2);
			return { path, anchor };
		});
}

const guideFiles = [
	join(ROOT, "AGENTS.md"),
	join(ROOT, "CLAUDE.md"),
	...markdownIn(CONVENTIONS),
	join(ROOT, ".claude", "skills", "README.md"),
	...readdirSync(join(ROOT, ".claude", "skills"))
		.filter((name) => name.startsWith("testify-"))
		.map((name) => join(ROOT, ".claude", "skills", name, "SKILL.md")),
];

describe("the agent guide", () => {
	/** AGENTS.md once held every convention, 362 KB, which every agent loaded into every session. */
	it("keeps AGENTS.md short enough to load on every request", () => {
		expect(statSync(join(ROOT, "AGENTS.md")).size).toBeLessThanOrEqual(AGENTS_BUDGET_BYTES);
	});

	it("lists every convention file in its folder's index", () => {
		const unlisted = markdownIn(CONVENTIONS)
			.filter((file) => !file.endsWith("README.md") || dirname(file) !== CONVENTIONS)
			.filter((file) => {
				const own = file.endsWith("README.md") ? dirname(dirname(file)) : dirname(file);
				const target = relative(own, file).replaceAll("\\", "/");
				const listedAs = target.endsWith("/README.md") ? [target, target.slice(0, -"README.md".length)] : [target];
				const index = read(join(own, "README.md"));
				return !listedAs.some((name) => index.includes(`](${name})`));
			})
			.map((file) => relative(ROOT, file));

		expect(unlisted).toEqual([]);
	});

	/** A renamed or moved section would otherwise leave a link that opens the right file at the wrong place, or none. */
	it("links only to files and headings that exist", () => {
		const broken = guideFiles.flatMap((file) =>
			linksIn(read(file)).flatMap(({ path, anchor }) => {
				const target = path === "" ? file : resolve(dirname(file), path);
				const where = `${relative(ROOT, file)} → ${path}${anchor === "" ? "" : `#${anchor}`}`;
				if (!existsSync(target)) return [`${where}: no such file`];
				if (anchor === "" || !target.endsWith(".md")) return [];
				return anchorsOf(read(target)).has(anchor) ? [] : [`${where}: no such heading`];
			}),
		);

		expect(broken).toEqual([]);
	});
});
