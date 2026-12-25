import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath, URL } from "node:url";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { wordsIn } from "./src/i18n/words.ts";

const resolver = createRequire(import.meta.url);

/** Resolved from this file, so it finds the copy the app itself imports whether npm hoisted it or nested it. */
const packageRoot = (name: string): string => dirname(resolver.resolve(`${name}/package.json`));

/** Marks what a shared module works out as it loads as droppable, so a page that wants one constant leaves zod behind. */
function pureConstants(): Plugin {
	return {
		name: "pure-constants",
		apply: "build",
		transform: {
			order: "post",
			filter: { id: /[\\/]shared[\\/]src[\\/].*\.ts$/ },
			handler(code) {
				const calls = this.parse(code).body.flatMap((node) => {
					const declaration = node.type === "ExportNamedDeclaration" ? node.declaration : node;
					if (declaration?.type !== "VariableDeclaration") return [];
					return declaration.declarations.flatMap(({ init }) => (init?.type === "CallExpression" ? [init] : []));
				});

				const marked = calls.reduceRight(
					(text, { start, end }) =>
						`${text.slice(0, start)}/* @__PURE__ */ (() => ${text.slice(start, end)})()${text.slice(end)}`,
					code,
				);
				return { code: marked, map: null };
			},
		},
	};
}

/** The page's CSP forbids `eval`, so zod's probe for it only raises a violation; its own settings say not to try. */
function zodWithoutEval(): Plugin {
	return {
		name: "zod-without-eval",
		apply: "build",
		transform: {
			filter: { id: /[\\/]zod[\\/]v4[\\/]core[\\/]core\.js$/ },
			handler: (code) => ({ code: `${code}\nconfig({ jitless: true });\n`, map: null }),
		},
	};
}

/** Answers `de.json?words=owner` with the owner console's words alone; see `src/i18n/words.ts` for the parts. */
function localeWords(): Plugin {
	return {
		name: "locale-words",
		enforce: "pre",
		transform: {
			filter: { id: /[\\/]locales[\\/]\w+\.json\?words=\w+$/ },
			handler(code, id) {
				const words = wordsIn(JSON.parse(code) as Parameters<typeof wordsIn>[0], id.split("?words=")[1] ?? "");
				// As Vite writes a large JSON file, because a browser reads it from a string twice as fast as from an object.
				return {
					code: `export default JSON.parse(${JSON.stringify(JSON.stringify(words))});`,
					moduleType: "js",
					map: null,
				};
			},
		},
	};
}

export default defineConfig(({ command, mode }) => {
	const env = loadEnv(mode, fileURLToPath(new URL("..", import.meta.url)), ["DASHBOARD_"]);
	const port = env.DASHBOARD_PORT ?? "3000";

	return {
		plugins: [react(), tailwind(), pureConstants(), zodWithoutEval(), localeWords()],
		define: { __DEV_ERRORS__: JSON.stringify(command === "serve") },
		resolve: {
			// The lockfile can still hold a React 18 at the root, so hoisted packages must resolve this workspace's React 19.
			dedupe: ["react", "react-dom"],
			alias: {
				"@": fileURLToPath(new URL("./src", import.meta.url)),
				"@repo": fileURLToPath(new URL("..", import.meta.url)),
				"@testify/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)),
				react: packageRoot("react"),
				"react-dom": packageRoot("react-dom"),
			},
		},
		server: {
			port: 5174,
			// Same-origin in the browser, so session cookies need no CORS.
			proxy: {
				"/api": {
					target: `http://localhost:${port}`,
					/** One line per outage rather than a stack per refused request; Vite registers its own handler just after calling this, so the replacement waits a tick. */
					configure: (proxy) => {
						let reported = false;

						proxy.on("proxyRes", () => {
							reported = false;
						});

						setTimeout(() => {
							proxy.removeAllListeners("error");
							proxy.on("error", (error, request, response) => {
								const code = "code" in error ? error.code : undefined;

								if (code !== "ECONNREFUSED" && code !== "ECONNRESET" && code !== "ECONNABORTED") {
									console.error(`[proxy] ${request.url ?? "?"}:`, error);
									return;
								}

								if (!reported) {
									reported = true;
									console.warn(`[proxy] The bot's API is not answering on port ${port}. Waiting for it.`);
								}

								if ("writeHead" in response && !response.headersSent) {
									response.writeHead(503, { "content-type": "application/json" });
									response.end(JSON.stringify({ error: { code: "api_down", message: "The bot is not running." } }));
								}
							});
						}, 0);
					},
				},
				// The counted link to the hosting partner, which the bot serves beside its API.
				"/go/": { target: `http://localhost:${port}` },
			},
		},
		build: {
			outDir: "dist",
			/** The first releases with native `light-dark()`; below them the polyfill stops a nested `color-scheme` working. */
			cssTarget: ["chrome123", "safari17.5", "firefox120", "edge123"],
			// A source map hands anybody the source tree in DevTools.
			sourcemap: false,
			rolldownOptions: {
				treeshake: {
					// Only these run anything when they load, so what a page does not use from a barrel is left out of it.
					moduleSideEffects: [
						{
							test: /[\\/](?:shared|dashboard)[\\/]src[\\/](?!main\.tsx|i18n[\\/]index\.ts).*\.tsx?$/,
							sideEffects: false,
						},
					],
				},
				output: {
					// `.env.example`, which the docs show, would be served as `/assets/.env-<hash>.js` and read as a leaked file.
					chunkFileNames: ({ name }) => `assets/${name.startsWith(".") ? name.slice(1) : "[name]"}-[hash].js`,
					codeSplitting: {
						groups: [
							{
								name: "zod",
								test: /node_modules[\\/]zod[\\/]|shared[\\/]src[\\/]schemas\.ts/,
								priority: 6,
							},
							{
								name: "markdown",
								test: /node_modules[\\/](?:marked|lowlight|highlight\.js|devlop|dequal)[\\/]/,
								priority: 5,
							},
							// React imports nothing else, so splitting it off keeps the vendor chunk under Vite's size warning.
							{ name: "react", test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/, priority: 4 },
							{ name: "vendor", test: /node_modules/, tags: ["$initial"], priority: 3 },
							{ name: "app", test: /[\\/]src[\\/](?!i18n[\\/]locales)/, tags: ["$initial"], priority: 2 },
							// What many pages share, in one file rather than thirty of a kilobyte each.
							{
								name: "common",
								test: /lucide-react|dashboard[\\/]src[\\/](?:app|components|config|hooks|lib)[\\/](?!sanitise)/,
								minShareCount: 5,
								priority: 1,
							},
						],
					},
				},
			},
		},
	};
});
