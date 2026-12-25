import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** Fails on what only goes wrong in the built dashboard. */

const DIST = resolve(process.cwd(), "dashboard", "dist");
const ASSETS = join(DIST, "assets");
const PUBLIC = resolve(process.cwd(), "dashboard", "public");

const VERSION = /version\s*[=:]\s*[`"']([\d]+\.[\d]+\.[\d]+)[`"']/g;

/** Identifiers only React ships beside its version, so another package's semver is not taken for a second React. */
const REACT_NEIGHBOUR =
	/useTransition|useFormStatus|useSyncExternalStore|rendererPackageName|react-dom|react\.transitional/;

/** Either side, because the DevTools descriptor names the renderer after the version rather than before it. */
const WINDOW = 220;

export function reactVersionsIn(code: string): string[] {
	const found = [...code.matchAll(VERSION)]
		.filter((match) => REACT_NEIGHBOUR.test(near(code, match.index, match[0].length)))
		.map(([, version]) => version)
		.filter((version) => version !== undefined);

	return [...new Set(found)].sort();
}

function near(code: string, index: number, length: number): string {
	return code.slice(Math.max(0, index - WINDOW), index) + code.slice(index + length, index + length + WINDOW);
}

/** The variables Lightning CSS substitutes a `light-dark()` with when it compiles the function away. */
const POLYFILLED = /--lightningcss-(?:light|dark)/;

export function schemeProblem(css: string): string | null {
	if (POLYFILLED.test(css)) return "`light-dark()` was compiled into variables rather than left to the browser.";
	if (!css.includes("light-dark(")) return "No `light-dark()` survived the build, so the palette has one theme.";

	return null;
}

export function filesUnder(root: string, prefix = ""): string[] {
	if (!existsSync(root)) return [];

	return readdirSync(root, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? filesUnder(join(root, entry.name), join(prefix, entry.name)) : [join(prefix, entry.name)],
	);
}

export function missingFrom(root: string, files: readonly string[]): string[] {
	return files.filter((file) => !existsSync(join(root, file)));
}

const STATIC_OWNER_IMPORT = /(?:from|import)\s*["']\.\/OwnerPage-[\w-]+\.js["']/;

export function ownerChunkProblem(files: Record<string, string>): string | null {
	const chunks = Object.keys(files).filter((name) => /^OwnerPage-[\w-]+\.js$/.test(name));
	if (chunks.length !== 1) return `Expected one owner console chunk, found ${String(chunks.length)}.`;

	const importer = Object.entries(files).find(
		([name, code]) => name.endsWith(".js") && !chunks.includes(name) && STATIC_OWNER_IMPORT.test(code),
	);
	return importer === undefined ? null : `${importer[0]} imports the owner console statically.`;
}

const MAP_POINTER = /[#@]\s*sourceMappingURL=/;

export function sourceMapProblem(files: Record<string, string>): string | null {
	const map = Object.keys(files).find((name) => name.endsWith(".map"));
	if (map !== undefined) return `The build ships a source map, ${map}, which rebuilds the original code.`;

	const pointer = Object.entries(files).find(([name, code]) => /\.(?:js|css)$/.test(name) && MAP_POINTER.test(code));
	return pointer === undefined ? null : `${pointer[0]} points the browser at a source map.`;
}

/** Zod's check for whether `eval` works, which the page's CSP refuses with a violation every time it runs. */
const EVAL_PROBE = ".jitless||";
const TOLD_JITLESS = /jitless\s*:\s*(?:!0|true)\b/;

export function evalProbeProblem(files: Record<string, string>): string | null {
	const chunk = Object.entries(files).find(([name, code]) => name.endsWith(".js") && code.includes(EVAL_PROBE));
	if (chunk === undefined) return null;

	// The chunk that holds zod loads before any that builds a schema, so the setting has to be in it.
	return TOLD_JITLESS.test(chunk[1])
		? null
		: `${chunk[0]} lets zod probe for eval, which the CSP refuses on every load.`;
}

const ZOD_LINK = /\/assets\/(zod-[\w-]+\.js)/;

/** Vite links everything the entry imports from the page, so Zod named there is downloaded on every first visit. */
export function zodOnEveryPageProblem(page: string): string | null {
	const chunk = ZOD_LINK.exec(page)?.[1];
	return chunk === undefined ? null : `index.html loads ${chunk}, so every visit downloads Zod.`;
}

function assetsMatching(extension: string): Record<string, string> {
	return Object.fromEntries(
		readdirSync(ASSETS)
			.filter((file) => file.endsWith(extension))
			.map((file) => [file, readFileSync(join(ASSETS, file), "utf8")]),
	);
}

function main(): void {
	if (!existsSync(ASSETS)) {
		console.error(`No build to check at ${ASSETS}. Run npm run build first.`);
		process.exit(1);
	}

	const scripts = assetsMatching(".js");
	const versions = reactVersionsIn(Object.values(scripts).join("\n"));

	if (versions.length > 1) {
		console.error(`The dashboard bundles ${String(versions.length)} copies of React: ${versions.join(", ")}.`);
		console.error("Check resolve.dedupe and the react aliases in dashboard/vite.config.ts.");
		process.exit(1);
	}

	const scheme = schemeProblem(Object.values(assetsMatching(".css")).join("\n"));

	if (scheme !== null) {
		console.error(scheme);
		console.error("Check build.cssTarget in dashboard/vite.config.ts.");
		process.exit(1);
	}

	const owner = ownerChunkProblem(scripts);

	if (owner !== null) {
		console.error(owner);
		console.error("Check codeSplitting in dashboard/vite.config.ts, and that only routes.tsx imports features/owner.");
		process.exit(1);
	}

	const probe = evalProbeProblem(scripts);

	if (probe !== null) {
		console.error(probe);
		console.error("Check zodWithoutEval in dashboard/vite.config.ts.");
		process.exit(1);
	}

	const zod = zodOnEveryPageProblem(readFileSync(join(DIST, "index.html"), "utf8"));

	if (zod !== null) {
		console.error(zod);
		console.error(
			"Something every page loads now uses a schema. See docs/conventions/dashboard/bundle-and-console.md.",
		);
		process.exit(1);
	}

	const maps = sourceMapProblem(
		Object.fromEntries(
			filesUnder(DIST).map((file) => [file, /\.(?:js|css)$/.test(file) ? readFileSync(join(DIST, file), "utf8") : ""]),
		),
	);

	if (maps !== null) {
		console.error(maps);
		console.error("Check build.sourcemap in dashboard/vite.config.ts.");
		process.exit(1);
	}

	const publicFiles = filesUnder(PUBLIC);
	const missing = missingFrom(DIST, publicFiles);

	if (missing.length > 0) {
		console.error(`The build left out ${missing.join(", ")} from dashboard/public.`);
		console.error("Check publicDir in dashboard/vite.config.ts.");
		process.exit(1);
	}

	// Crawlers that run no script read these; a build that skipped them would serve every public page empty.
	const prerendered = ["prerender/pages.json", "llms.txt", "llms-full.txt", "docs/setup.md"].filter(
		(file) => !existsSync(join(DIST, file)),
	);

	if (prerendered.length > 0) {
		console.error(`The build has no ${prerendered.join(", ")}.`);
		console.error("Check that dashboard's build runs scripts/prerender.ts after vite build.");
		process.exit(1);
	}

	console.log(`One copy of React in the bundle: ${versions[0] ?? "none found"}`);
	console.log("`light-dark()` reaches the browser intact.");
	console.log(`All ${String(publicFiles.length)} files from dashboard/public are in the build.`);
	console.log("The owner console is its own chunk, loaded only on demand.");
	console.log("No source maps: the browser gets only the minified bundle.");
	console.log("Zod is told not to probe for eval, so the CSP raises nothing on load.");
	console.log("The public pages, llms.txt and the docs' Markdown are pre-rendered for crawlers.");
}

if (require.main === module) main();
