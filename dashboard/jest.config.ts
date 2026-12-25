import { type Config } from "jest";

const config: Config = {
	displayName: "dashboard",
	rootDir: ".",
	// `jest-fixed-jsdom` keeps the fetch and stream globals MSW needs, which plain jsdom deletes.
	testEnvironment: "jest-fixed-jsdom",
	setupFilesAfterEnv: ["<rootDir>/src/test/setup.ts"],
	transform: {
		"^.+\\.[mc]?[tj]sx?$": [
			"@swc/jest",
			{
				jsc: {
					transform: {
						react: { runtime: "automatic" },
						// react-router reads Vite's `import.meta.hot`, which CommonJS cannot parse; nothing here runs under HMR.
						optimizer: { globals: { vars: { "import.meta.hot": "undefined" } } },
					},
				},
			},
		],
		"\\.(?:md|example)$": "<rootDir>/src/test/rawText.cjs",
	},
	// These ship ESM only, so they are transformed rather than skipped with the rest of node_modules.
	transformIgnorePatterns: [
		`/node_modules/(?!(${[
			"react-router",
			"@remix-run/route-pattern",
			"cookie-es",
			"msw",
			"@msw/url",
			"@mswjs/interceptors",
			"@open-draft/until",
			"rettime",
			"until-async",
			"cookie",
			"marked",
			"lowlight",
			"devlop",
		].join("|")})/)`,
	],
	moduleNameMapper: {
		// Vite hands these over as text; `rawText.cjs` does the same for the files they name.
		"^@repo/(.*)\\?raw$": "<rootDir>/../$1",
		// `vite.config.ts` splits a language between the pages that show it; a test gets the whole file.
		"^(\\./locales/.*\\.json)\\?words=\\w+$": "$1",
		// Vite hands an imported image over as its address, so a test gets one that names no real file.
		"\\.svg$": "<rootDir>/src/test/fileMock.ts",
		// The lockfile can still hold a React 18 at the root, so both are pinned to the workspace's React 19.
		"^react$": "<rootDir>/node_modules/react",
		"^react/(.*)$": "<rootDir>/node_modules/react/$1",
		"^react-dom$": "<rootDir>/node_modules/react-dom",
		"^react-dom/(.*)$": "<rootDir>/node_modules/react-dom/$1",
		"^@/(.*)$": "<rootDir>/src/$1",
		"^@testify/shared$": "<rootDir>/../shared/src/index.ts",
		"^@testify/shared/(.*)$": "<rootDir>/../shared/src/$1",
		"\\.css$": "<rootDir>/src/test/styleMock.ts",
	},
	collectCoverageFrom: ["src/**/*.{ts,tsx}", "!src/components/ui/**", "!src/main.tsx", "!src/**/*.d.ts"],
};

export default config;
