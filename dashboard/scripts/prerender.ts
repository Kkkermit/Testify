// Writes the public pages as HTML, and the docs as Markdown and llms.txt, into dist/ after `vite build`.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import type * as Prerender from "@/features/docs/prerender";

const DASHBOARD = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(DASHBOARD, "dist");

/** `git+https://github.com/owner/repo.git` as `https://github.com/owner/repo`. */
function repositoryUrl(manifest: { repository?: { url?: string } }): string {
	const url = manifest.repository?.url ?? "";
	return url.replace(/^git\+/, "").replace(/\.git$/, "");
}

async function write(path: string, text: string): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, text);
}

// Vite loads the module, so the app's aliases and `?raw` imports resolve exactly as they do on the website.
const server = await createServer({
	configFile: join(DASHBOARD, "vite.config.ts"),
	server: { middlewareMode: true, hmr: false },
	appType: "custom",
	logLevel: "error",
});

try {
	const { prerenderSite } = (await server.ssrLoadModule("/src/features/docs/prerender.ts")) as typeof Prerender;
	const manifest = JSON.parse(await readFile(join(DASHBOARD, "..", "package.json"), "utf8")) as {
		version: string;
		repository?: { url?: string };
	};
	const site = await prerenderSite(repositoryUrl(manifest), manifest.version);

	await write(join(DIST, "prerender", "pages.json"), JSON.stringify(site.pages));
	await write(join(DIST, "llms.txt"), site.llms);
	await write(join(DIST, "llms-full.txt"), site.llmsFull);
	for (const [slug, markdown] of Object.entries(site.markdown)) await write(join(DIST, "docs", `${slug}.md`), markdown);

	process.stdout.write(
		`Pre-rendered ${String(Object.keys(site.pages).length)} pages, llms.txt and ${String(Object.keys(site.markdown).length)} Markdown docs.\n`,
	);
} finally {
	await server.close();
}
