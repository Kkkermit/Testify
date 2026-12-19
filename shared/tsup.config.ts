import { defineConfig } from "tsup";

/** Only the bot's `dist/` reads this build; TypeScript, Jest and Vite resolve `@testify/shared` to the source. */
export default defineConfig({
	entry: ["src/index.ts"],
	outDir: "dist",
	format: ["cjs", "esm"],
	target: "node22",
	// No declarations: `types` points at src/index.ts, so every type consumer already reads the source.
	dts: false,
	sourcemap: true,
	clean: true,
});
