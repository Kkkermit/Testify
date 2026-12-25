import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	evalProbeProblem,
	filesUnder,
	missingFrom,
	ownerChunkProblem,
	reactVersionsIn,
	schemeProblem,
	sourceMapProblem,
	zodOnEveryPageProblem,
} from "../../scripts/verifyBundle";

/** Two React copies in one bundle are caught, and nothing else is mistaken for one. */
describe("reactVersionsIn", () => {
	it("finds the version React exports beside its hooks", () => {
		const code = "e.useTransition=function(){return w.H.useTransition()},e.version=`19.2.8`";

		expect(reactVersionsIn(code)).toEqual(["19.2.8"]);
	});

	it("finds the version in the DevTools renderer descriptor", () => {
		expect(reactVersionsIn("var Rp={bundleType:0,version:`19.2.8`,rendererPackageName:`react-dom`}")).toEqual([
			"19.2.8",
		]);
	});

	/** React 18 hoisted beside the dashboard's 19, so every hook read a null dispatcher. */
	it("reports both when two copies are bundled", () => {
		const code = [
			"e.useTransition=function(){return w.H.useTransition()},e.version=`19.2.8`",
			"t.useSyncExternalStore=function(){},t.version=`18.3.1`",
		].join("\n");

		expect(reactVersionsIn(code)).toEqual(["18.3.1", "19.2.8"]);
	});

	/** dompurify writes its own version the same way, and counting it failed a build with nothing wrong. */
	it("ignores another package that exports a semver the same way", () => {
		const code = "let t=e=>Uy(e);if(t.version=`3.4.13`,t.removed=[],!e||!e.document)";

		expect(reactVersionsIn(code)).toEqual([]);
	});

	it("ignores a version far from anything React owns", () => {
		expect(reactVersionsIn(`${"x".repeat(400)}useTransition${"y".repeat(400)}version="1.2.3"`)).toEqual([]);
	});

	it("finds nothing in a bundle with no version strings at all", () => {
		expect(reactVersionsIn("const a = 1;")).toEqual([]);
	});
});

/** A polyfilled or missing `light-dark()` in the built CSS is caught. */
describe("schemeProblem", () => {
	it("passes a stylesheet that left the function to the browser", () => {
		expect(schemeProblem(":root{--color-card:light-dark(#ffffff,#12121c)}")).toBeNull();
	});

	/** A token substituted at `:root` cannot be changed by a nested `color-scheme`, which is the whole mechanism. */
	it("fails a stylesheet where the function was compiled into variables", () => {
		const css = ":root{--color-card:var(--lightningcss-light,#ffffff)var(--lightningcss-dark,#12121c)}";

		expect(schemeProblem(css)).toMatch(/compiled into variables/);
	});

	it("fails a stylesheet that lost the function altogether", () => {
		expect(schemeProblem(":root{--color-card:#12121c}")).toMatch(/one theme/);
	});
});

/** Files copied from `dashboard/public` are all present in the build. */
describe("the public tree", () => {
	let source: string;
	let build: string;

	beforeEach(() => {
		source = mkdtempSync(join(tmpdir(), "testify-public-"));
		build = mkdtempSync(join(tmpdir(), "testify-built-"));

		for (const root of [source, build]) {
			mkdirSync(join(root, ".well-known"));
			writeFileSync(join(root, "robots.txt"), "User-agent: *\n");
			writeFileSync(join(root, ".well-known", "security.txt"), "Contact: mailto:a@b.c\n");
		}
	});

	afterEach(() => {
		for (const root of [source, build]) rmSync(root, { recursive: true, force: true });
	});

	it("lists every file, including the ones in a dotted directory", () => {
		expect(filesUnder(source).sort()).toEqual([join(".well-known", "security.txt"), "robots.txt"]);
	});

	it("lists nothing for a directory that is not there", () => {
		expect(filesUnder(join(source, "nope"))).toEqual([]);
	});

	it("reports nothing when the build carries them all", () => {
		expect(missingFrom(build, filesUnder(source))).toEqual([]);
	});

	it("names the file a build left behind", () => {
		rmSync(join(build, ".well-known", "security.txt"));

		expect(missingFrom(build, filesUnder(source))).toEqual([join(".well-known", "security.txt")]);
	});
});

/** The owner console is served only to owners, so the build fails if any other file would need it to load. */
describe("ownerChunkProblem", () => {
	const lazy = 'const a=()=>import("./OwnerPage-Ab1.js")';

	it("passes one owner chunk that everything else loads lazily", () => {
		expect(ownerChunkProblem({ "index-1.js": lazy, "OwnerPage-Ab1.js": "export{}" })).toBeNull();
	});

	it("fails when another file imports it statically", () => {
		expect(
			ownerChunkProblem({
				"AppearancePage-2.js": 'import{a as b}from"./OwnerPage-Ab1.js";',
				"OwnerPage-Ab1.js": "export{}",
			}),
		).toMatch(/AppearancePage-2\.js imports the owner console statically/);
		expect(ownerChunkProblem({ "x.js": 'import"./OwnerPage-Ab1.js";', "OwnerPage-Ab1.js": "" })).not.toBeNull();
	});

	it("fails when the console has no chunk of its own, or more than one", () => {
		expect(ownerChunkProblem({ "index-1.js": lazy })).toMatch(/found 0/);
		expect(ownerChunkProblem({ "OwnerPage-a.js": "", "OwnerPage-b.js": "" })).toMatch(/found 2/);
	});
});

describe("evalProbeProblem", () => {
	const probe =
		"var S=o(()=>{if(Me.jitless||typeof navigator<`u`)return!1;try{return Function(``),!0}catch{return!1}});";

	/** The probe raised a CSP violation on every page load until the setting moved into the chunk that holds zod. */
	it("passes when the chunk holding zod's probe also switches it off", () => {
		expect(evalProbeProblem({ "vendor-1.js": `${probe}Ce({jitless:!0});` })).toBeNull();
		expect(evalProbeProblem({ "index-1.js": "nothing of zod here" })).toBeNull();
	});

	it("fails when the setting sits in a chunk that loads after the schemas are built", () => {
		expect(evalProbeProblem({ "vendor-1.js": probe, "index-2.js": "Ce({jitless:!0});" })).toMatch(
			/vendor-1\.js lets zod probe for eval/,
		);
	});
});

describe("sourceMapProblem", () => {
	it("passes a build of minified files alone", () => {
		expect(sourceMapProblem({ "assets/index-a1.js": "console.log(1)", "assets/index-a1.css": "a{}" })).toBeNull();
	});

	/** DevTools rebuilt the dashboard's whole source tree from the maps a build once shipped beside every file. */
	it("refuses a build that ships a map file", () => {
		expect(sourceMapProblem({ "assets/index-a1.js": "x", "assets/index-a1.js.map": "" })).toContain(
			"assets/index-a1.js.map",
		);
	});

	it("refuses a file that points the browser at a map", () => {
		expect(sourceMapProblem({ "assets/index-a1.js": "x\n//# sourceMappingURL=index-a1.js.map" })).toContain(
			"assets/index-a1.js",
		);
		expect(sourceMapProblem({ "assets/index-a1.css": "a{}\n/*# sourceMappingURL=index-a1.css.map */" })).toContain(
			"assets/index-a1.css",
		);
	});
});

/** One schema used by code every page loads put 27 kB back into the first visit, and nothing else said so. */
describe("zodOnEveryPageProblem", () => {
	const page = (chunk: string): string =>
		`<script type="module" src="/assets/index-Ab1.js"></script><link rel="modulepreload" href="/assets/${chunk}">`;

	it("names the chunk when the page links it, and passes a page that does not", () => {
		expect(zodOnEveryPageProblem(page("zod-Dx_3-f.js"))).toContain("zod-Dx_3-f.js");
		expect(zodOnEveryPageProblem(page("vendor-Dx3.js"))).toBeNull();
	});
});
