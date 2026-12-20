import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import prettier from "eslint-config-prettier";
import importX from "eslint-plugin-import-x";
import ts from "typescript-eslint";

export default defineConfig(
	// Build output at any depth, `.claude/skills`, which is vendored, and the separate checkouts a coding agent makes.
	{
		ignores: [
			"**/dist/**",
			"**/coverage/**",
			"**/node_modules/**",
			"assets/**",
			"site/**",
			".codebase-notes/**",
			".claude/skills/**",
			".claude/worktrees/**",
		],
	},
	js.configs.recommended,
	ts.configs.recommendedTypeChecked,
	ts.configs.stylisticTypeChecked,
	{
		languageOptions: {
			parserOptions: {
				projectService: {
					// Config files, and the dashboard's `?raw` Jest transform, which no tsconfig includes.
					allowDefaultProject: ["eslint.config.mjs", "commitlint.config.mjs", "dashboard/src/test/rawText.cjs"],
				},
				tsconfigRootDir: import.meta.dirname,
			},
		},
		plugins: { "import-x": importX },
		settings: { "import-x/resolver": { typescript: { project: "./tsconfig.json" }, node: true } },
		rules: {
			eqeqeq: ["error", "always"],
			"no-var": "error",
			"prefer-const": "error",
			"no-console": "error",
			"object-shorthand": ["error", "always"],

			"import-x/no-extraneous-dependencies": "error",
			"import-x/no-cycle": ["error", { maxDepth: 6 }],
			"import-x/no-duplicates": "error",
			"import-x/order": [
				"error",
				{
					groups: ["builtin", "external", "parent", "sibling", "index"],
					alphabetize: { order: "asc", caseInsensitive: true },
					"newlines-between": "never",
				},
			],

			"@typescript-eslint/no-floating-promises": "error",
			"@typescript-eslint/no-misused-promises": "error",
			"@typescript-eslint/no-unnecessary-condition": "error",
			"@typescript-eslint/switch-exhaustiveness-check": "error",
			"@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
			"@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],

			// discord.js entities define `toString()`; `no-base-to-string` still catches a plain object.
			"@typescript-eslint/restrict-template-expressions": "off",
			"@typescript-eslint/no-base-to-string": "error",

			// Build embeds with `embed()` from src/lib/discord/embeds.util.ts so they all look the same.
			"no-restricted-syntax": [
				"error",
				{
					selector: "NewExpression[callee.name='EmbedBuilder']",
					message: "Use embed() from src/lib/discord/embeds.util.ts instead of building an embed by hand.",
				},
				// The dashboard renders text a manager typed, and these four undo React's escaping.
				{
					selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
					message: "React escapes text for a reason. Render it as a child instead.",
				},
				{
					selector: "MemberExpression[property.name=/^(innerHTML|outerHTML)$/]",
					message: "Assigning HTML is an XSS vector. Set textContent, or render it through React.",
				},
				{
					selector: "CallExpression[callee.name='eval']",
					message: "eval() executes whatever reaches it, and the CSP blocks it in the browser anyway.",
				},
				{
					selector: "NewExpression[callee.name='Function']",
					message: "new Function() is eval() with a longer name.",
				},
			],
		},
	},
	{
		// These require files by path: the loader to find commands, and the wipe to name each collection's model.
		files: ["src/core/loader.ts", "scripts/wipeDatabase.ts"],
		rules: { "@typescript-eslint/no-require-imports": "off" },
	},
	{
		// The three files allowed to build an embed.
		files: ["src/lib/discord/embeds.util.ts", "src/core/errors.ts", "src/buttons/errorTriage.ts"],
		rules: { "no-restricted-syntax": "off" },
	},
	{
		// Inside the layers the barrels are built from, a barrel import invites a cycle, so these import the module.
		files: ["src/lib/**/*.ts", "src/core/**/*.ts", "src/database/**/*.ts"],
		ignores: ["src/lib/index.ts", "src/lib/*/index.ts"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							regex: "^@lib(/[^/]+)?$",
							message: "Import the module itself, e.g. @lib/music/musicQueue.util — a barrel here invites a cycle.",
						},
					],
				},
			],
		},
	},
	{
		// Everything else imports a domain's barrel, so a module can move inside its folder.
		files: [
			"src/commands/**/*.ts",
			"src/buttons/**/*.ts",
			"src/events/**/*.ts",
			"src/menus/**/*.ts",
			"src/api/**/*.ts",
			"src/jobs/**/*.ts",
		],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							regex: "^@lib/[^/]+/.+",
							message: "Import from the domain's barrel, e.g. @lib/music, rather than from a module inside it.",
						},
					],
				},
			],
		},
	},
	{
		// The dashboard's DevTools greeting and self-XSS warning exist to be read in the console.
		files: ["dashboard/src/lib/consoleGreeting.ts"],
		rules: { "no-console": "off" },
	},
	{
		// A `.cjs` file is CommonJS, so `module` is real there.
		files: ["**/*.cjs"],
		languageOptions: { sourceType: "commonjs", globals: { module: "writable" } },
	},
	{
		// Scripts write to a terminal, and tooling may import development dependencies.
		files: ["scripts/**/*.ts", "**/*.config.ts"],
		rules: {
			"no-console": "off",
			"@typescript-eslint/no-unsafe-assignment": "off",
			"import-x/no-extraneous-dependencies": ["error", { devDependencies: true }],
		},
	},
	{
		// Tests drive mocks and partial shapes that the type-aware rules cannot follow.
		files: ["tests/**/*.ts"],
		rules: {
			"no-console": "off",
			"@typescript-eslint/dot-notation": "off",
			"@typescript-eslint/no-unnecessary-condition": "off",
			"@typescript-eslint/no-unsafe-argument": "off",
			"@typescript-eslint/no-unsafe-assignment": "off",
			"@typescript-eslint/no-unsafe-call": "off",
			"@typescript-eslint/no-unsafe-member-access": "off",
			"@typescript-eslint/unbound-method": "off",
			"import-x/no-extraneous-dependencies": ["error", { devDependencies: true }],
		},
	},
	prettier,
);
