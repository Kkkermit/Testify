import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assetPath } from "@core/paths";
import { figletText, parseFigFont } from "@lib/format/figlet.util";

/** What figlet.js 1.13 drew for each text with its default font and options, recorded before it was replaced. */
const recorded = JSON.parse(readFileSync(join(__dirname, "figlet.cases.json"), "utf8")) as [string, string][];

describe("figletText", () => {
	it("has recorded cases to compare, so a broken fixture cannot pass vacuously", () => {
		expect(recorded.length).toBeGreaterThan(80);
	});

	/** `/fun ascii` drew with figlet before, and a server's members would notice art that changed shape. */
	it("draws exactly what figlet drew, smushing included", () => {
		const different = recorded.filter(([text, art]) => figletText(text) !== art).map(([text]) => text);

		expect(different).toEqual([]);
	});

	it("skips a character the font has no drawing for, and draws nothing when it has none", () => {
		expect(figletText("a😀b")).toBe(figletText("ab"));
		expect(figletText("😀中")).toBe("");
	});

	it("stacks lines of text the way FIGlet does", () => {
		const art = figletText("a\nb").split("\n");

		expect(art.length).toBeGreaterThan(6);
		expect(art.length).toBeLessThan(12);
	});
});

describe("parseFigFont", () => {
	const font = readFileSync(assetPath("figlet", "standard.flf"), "utf8");

	it("reads every character the Standard font draws", () => {
		const parsed = parseFigFont(font);

		expect(parsed.height).toBe(6);
		expect(parsed.glyphs.size).toBeGreaterThan(200);
		expect(parsed.glyphs.get("A".charCodeAt(0))).toHaveLength(6);
	});

	it("refuses a file that is not a FIGfont, and a font it cannot lay out", () => {
		expect(() => parseFigFont("not a font")).toThrow();
		expect(() => parseFigFont(font.replace(/^flf2a\$ 6 5 16 15 15 0 24463/, "flf2a$ 6 5 16 15 15 0 0"))).toThrow();
	});
});
