import { readdirSync, readFileSync, statSync } from "node:fs";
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
});
