import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * What WebKit asks of the element it takes the status bar's colour from (`LocalFrameView::fixedContainerEdges`). Without
 * one it blurs the top of a page opened from the Home Screen, which no browser here can show.
 */

const ROOT = resolve(__dirname, "..", "..");
const INDEX = readFileSync(resolve(ROOT, "index.html"), "utf8");
const RULE = /\.status-bar-edge \{([^}]*)\}/.exec(readFileSync(resolve(ROOT, "src/index.css"), "utf8"))?.[1] ?? "";

describe("the strip iOS colours the status bar from", () => {
	it("is in the page itself, so it is there before any script runs", () => {
		expect(INDEX.indexOf('class="status-bar-edge')).toBeGreaterThan(INDEX.indexOf("<body>"));
		expect(INDEX.indexOf('class="status-bar-edge')).toBeLessThan(INDEX.indexOf('id="root"'));
	});

	it("is fixed across the top, has a colour, and is taller than the 10px WebKit takes for a border", () => {
		expect(RULE).toMatch(/position: fixed;/);
		expect(RULE).toMatch(/inset: 0 0 auto;/);
		expect(RULE).toMatch(/background-color: var\(--color-background\);/);
		expect(Number(/height: (\d+)px;/.exec(RULE)?.[1])).toBeGreaterThan(10);
	});

	it("neither covers the header nor takes a tap", () => {
		expect(RULE).toMatch(/background-clip: text;/);
		expect(RULE).toMatch(/pointer-events: none;/);
	});
});
