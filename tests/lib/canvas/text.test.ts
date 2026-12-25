import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { createCanvas } from "@napi-rs/canvas";
import { fontCharacters } from "../../../scripts/fallbackFonts";
import {
	cardFontStatus,
	clusters,
	COVERAGE_KEPT,
	drawText,
	fallbackFamilies,
	fontCovers,
	fontSources,
	measureText,
	missingFontsNote,
	readFallback,
	SANS,
	textRuns,
	wrapLines,
} from "@lib/canvas/text.util";

const NO_SYSTEM = { emoji: [], other: [] };

describe("clusters", () => {
	/** A family emoji or a flag is several code points, and cutting between them draws half a person. */
	it("keeps what a reader sees as one character together", () => {
		expect(clusters("a👨‍👩‍👧🇬🇧b")).toEqual(["a", "👨‍👩‍👧", "🇬🇧", "b"]);
	});
});

describe("textRuns", () => {
	const bundledOnly = (family: string, cluster: string) => family === SANS && /^[\x20-\x7e]+$/.test(cluster);

	it("keeps text the first font can draw in one run", () => {
		expect(textRuns("Kkermit 102", SANS, bundledOnly, NO_SYSTEM)).toEqual([{ text: "Kkermit 102", family: SANS }]);
	});

	/** A name with one character the bundled font lacks was drawn as a box. */
	it("hands a character the bundled fonts lack to an installed font that has it", () => {
		const covers = (family: string, cluster: string) => bundledOnly(family, cluster) || family === "IPAGothic";

		expect(textRuns("Kkermit ツ", SANS, covers, { emoji: [], other: ["IPAGothic"] })).toEqual([
			{ text: "Kkermit ", family: SANS },
			{ text: "ツ", family: "IPAGothic" },
		]);
	});

	/** A symbol font can draw a flag as two boxed letters, so an emoji font is asked first. */
	it("asks an emoji font first for flags and pictographs", () => {
		const covers = () => true;

		expect(textRuns("🇬🇧", SANS, covers, { emoji: ["Noto Color Emoji"], other: ["DejaVu Sans"] })).toEqual([
			{ text: "🇬🇧", family: "Noto Color Emoji" },
		]);
	});

	it("falls back to the first font when nothing has the character", () => {
		expect(textRuns("ツ", SANS, () => false, NO_SYSTEM)).toEqual([{ text: "ツ", family: SANS }]);
	});
});

describe("drawing with the bundled fonts", () => {
	const draw = createCanvas(400, 100).getContext("2d");

	it("finds the bundled font covering Latin and not a private-use character", () => {
		measureText(draw, "x", { size: 20, colour: "#fff" });

		expect(fontCovers(draw, SANS, "K")).toBe(true);
		expect(fontCovers(draw, SANS, "")).toBe(false);
	});

	/** Every new character in a name added a remembered answer per family tried, with nothing ever let go. */
	it("forgets what it measured once it holds as many answers as it keeps", () => {
		const metrics = { width: 1, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 1, actualBoundingBoxAscent: 1 };
		const measured = jest.fn(() => ({ ...metrics, actualBoundingBoxDescent: 0 }));
		const fake = { save: jest.fn(), restore: jest.fn(), font: "", measureText: measured } as never;

		fontCovers(fake, "Bounded", "a");
		const once = measured.mock.calls.length;
		fontCovers(fake, "Bounded", "a");
		expect(measured.mock.calls.length).toBe(once);

		for (let point = 0; point < COVERAGE_KEPT; point += 1) fontCovers(fake, "Bounded", `b${String(point)}`);
		const filled = measured.mock.calls.length;
		fontCovers(fake, "Bounded", "a");
		expect(measured.mock.calls.length).toBeGreaterThan(filled);
	});

	/** A long name ran under the figure beside it. */
	it("keeps text inside its room, shrinking and then ending in an ellipsis", () => {
		const long = "An extraordinarily long display name that cannot possibly fit";
		const width = drawText(draw, long, 0, 50, { size: 26, colour: "#fff", maxWidth: 200, minSize: 20 });

		expect(width).toBeLessThanOrEqual(200);
		expect(measureText(draw, long, { size: 26, colour: "#fff" })).toBeGreaterThan(200);
	});
});

describe("wrapLines", () => {
	const draw = createCanvas(10, 10).getContext("2d");
	const style = { size: 20, colour: "#fff" };

	it("keeps a short title on one line", () => {
		expect(wrapLines(draw, "Deli Girl", style, 400, 2)).toEqual(["Deli Girl"]);
	});

	/** A music-video title runs to a paragraph; the card holds two lines and says the rest was cut. */
	it("stops at the line limit and ends with an ellipsis", () => {
		const lines = wrapLines(draw, "word ".repeat(60).trim(), style, 200, 2);

		expect(lines).toHaveLength(2);
		expect(lines[1]?.endsWith("…")).toBe(true);
		expect(measureText(draw, lines[1] ?? "", style)).toBeLessThanOrEqual(200);
	});

	it("cuts a single word too long for the line rather than overflowing", () => {
		const [line] = wrapLines(draw, "a".repeat(200), style, 120, 1);

		expect(line?.endsWith("…")).toBe(true);
		expect(measureText(draw, line ?? "", style)).toBeLessThanOrEqual(120);
	});

	it("breaks a word too long for the line onto the next one, so text without spaces is all there", () => {
		const lines = wrapLines(draw, "a".repeat(200), style, 120);

		expect(lines.join("")).toBe("a".repeat(200));
		expect(lines.every((line) => measureText(draw, line, style) <= 120)).toBe(true);
	});

	it("wraps without a limit when none is given", () => {
		expect(wrapLines(draw, "one two three four five six", style, 90).length).toBeGreaterThan(2);
	});
});

/** Every source file but the ones named whose text matches. */
function filesMatching(pattern: RegExp, ...except: string[]): string[] {
	const root = resolve(__dirname, "../../../src");

	return readdirSync(root, { recursive: true, encoding: "utf8" })
		.filter((path) => path.endsWith(".ts") && !except.some((name) => path.endsWith(name)))
		.filter((path) => pattern.test(readFileSync(join(root, path), "utf8")));
}

describe("text on every card", () => {
	/** A card that named `sans-serif` got whatever the host chose, which on Windows drew digits and no letters. */
	it("is drawn through drawText and never with a font the host picks", () => {
		// The transcript page's stylesheet is read by the reader's browser, where a generic family is the fallback.
		const allowed = ["text.util.ts", "transcriptHtml.util.ts"];

		expect(filesMatching(/\.(fillText|strokeText)\(|\.font\s*=|sans-serif/, ...allowed)).toEqual([]);
	});
});

describe("the drawing library", () => {
	/** Loaded with the bot, it and the fonts held about 35 MB in a bot that had yet to draw anything. */
	it("is loaded by the first card, not by an import", () => {
		const loaded = jest.fn(() => ({}));
		jest.isolateModules(() => {
			jest.doMock("@napi-rs/canvas", loaded);
			jest.requireActual("@lib/canvas");
		});
		jest.dontMock("@napi-rs/canvas");

		expect(loaded).not.toHaveBeenCalled();
	});
});

/** A host that builds from source has no emoji or Chinese, Japanese and Korean fonts, so cards drew boxes there. */
describe("the bundled fallback fonts", () => {
	const fonts = readFallback();

	it("has one font for each language and one for emoji, each on disk", () => {
		const files = readdirSync(resolve(__dirname, "../../../assets/fonts/fallback"));
		const manifest = JSON.parse(
			readFileSync(resolve(__dirname, "../../../assets/fonts/fallback/manifest.json"), "utf8"),
		) as { emoji: { file: string }; languages: { file: string }[] };

		expect(fonts.emoji).not.toBeNull();
		expect(fonts.languages.map(({ font }) => font.family)).toEqual(["Card JP", "Card KR", "Card SC"]);
		expect([manifest.emoji, ...manifest.languages].filter(({ file }) => !files.includes(file))).toEqual([]);
	});

	/** Each keeps only what the fonts before it lack, which is what keeps the three small. */
	it("never has two fonts claim the same character", () => {
		const claimed = fonts.languages.flatMap(({ ranges }) =>
			ranges.flatMap(([start, end]) => Array.from({ length: end - start + 1 }, (_, index) => start + index)),
		);

		expect(new Set(claimed).size).toBe(claimed.length);
	});

	/** As on a host with no fonts: the cards' own draw Latin, and anything else only a bundled font holding it draws. */
	const bareHost = (family: string, cluster: string): boolean =>
		family === SANS ? /^[\x20-\x7e]+$/.test(cluster) : [...fallbackFamilies(cluster, fonts)].includes(family);

	it("sends Chinese, Japanese, Korean and an emoji to a bundled font when nothing is installed", () => {
		const runs = textRuns("们 日本 한 😀", SANS, bareHost, NO_SYSTEM, (cluster) => fallbackFamilies(cluster, fonts));
		const drawnBy = (text: string): string | undefined => runs.find((run) => run.text.includes(text))?.family;

		expect(drawnBy("们")).toBe("Card SC");
		expect(drawnBy("日")).toBe("Card JP");
		expect(drawnBy("本")).toBe("Card JP");
		expect(drawnBy("한")).toBe("Card KR");
		expect(drawnBy("😀")).toBe("Card Emoji");
	});

	/**
	 * Read from each file's own character map, so the answer is the same on every host: measuring against a font that
	 * does not exist agreed with the bundled one on macOS, whose own Chinese fonts drew the same character.
	 */
	it("draws each of those characters from a bundled font whose own file holds it", () => {
		const manifest = JSON.parse(readFileSync(join(FALLBACK, "manifest.json"), "utf8")) as {
			emoji: { family: string; file: string };
			languages: { family: string; file: string }[];
		};
		const files = new Map([manifest.emoji, ...manifest.languages].map(({ family, file }) => [family, file]));

		for (const text of ["们", "日", "한", "😀", "丟", "★"]) {
			const [family] = fallbackFamilies(text, fonts);
			const file = files.get(family ?? "");
			expect(file).toBeDefined();
			expect(woff2Characters(readFileSync(join(FALLBACK, file ?? ""))).has(text.codePointAt(0) ?? 0)).toBe(true);
		}
	});

	it("reads every character a font's manifest claims from the font's own file", () => {
		const manifest = JSON.parse(readFileSync(join(FALLBACK, "manifest.json"), "utf8")) as {
			languages: { file: string; ranges: string }[];
		};
		for (const { file, ranges } of manifest.languages) {
			const held = woff2Characters(readFileSync(join(FALLBACK, file)));
			const claimed = ranges.split(",").flatMap((range) => {
				const [start = 0, end = start] = range.split("-").map((hex) => Number.parseInt(hex, 16));
				return Array.from({ length: end - start + 1 }, (_, index) => start + index);
			});
			expect(claimed.filter((code) => !held.has(code))).toEqual([]);
		}
	});

	it("asks the fallback nothing about text the cards' own fonts draw", () => {
		const asked: string[] = [];
		textRuns("Kkermit 102", SANS, bareHost, NO_SYSTEM, (cluster) => {
			asked.push(cluster);
			return [];
		});

		expect(asked).toEqual([]);
	});

	/** An emoji font holds digits and some CJK symbols, but text belongs in a text font when the bot has one. */
	it("tries a bundled font before an installed emoji font for a character that is not an emoji", () => {
		const covers = (family: string): boolean => family === "Noto Color Emoji" || family === "Card JP";
		const runs = textRuns("日", SANS, covers, { emoji: ["Noto Color Emoji"], other: [] }, () => ["Card JP"]);

		expect(runs).toEqual([{ text: "日", family: "Card JP" }]);
	});

	it("loads only the font that holds the character", () => {
		const fresh = readFallback();

		expect([...fallbackFamilies("日", fresh)]).toEqual(["Card JP"]);
		expect(fresh.languages.filter(({ font }) => font.registered).map(({ font }) => font.family)).toEqual(["Card JP"]);
	});

	it("says where each kind of character comes from on any host", () => {
		const none = { emoji: null, languages: [] };

		expect(fontSources({ emoji: true, cjk: true }, none)).toEqual({ emoji: "system", cjk: "system" });
		expect(fontSources({ emoji: false, cjk: false }, fonts)).toEqual({ emoji: "bundled", cjk: "bundled" });
		expect(fontSources({ emoji: false, cjk: false }, none)).toEqual({ emoji: "missing", cjk: "missing" });
		expect(fontSources({ emoji: true, cjk: false }, none)).toEqual({ emoji: "system", cjk: "missing" });
	});

	/** With the folder in the repository no host is left without either, whatever it has installed. */
	it("leaves nothing missing on this machine", () => {
		expect(cardFontStatus()).not.toMatchObject({ emoji: "missing" });
		expect(cardFontStatus()).not.toMatchObject({ cjk: "missing" });
	});
});

describe("missingFontsNote", () => {
	it("warns at start-up only when cards would draw boxes, naming what is missing", () => {
		expect(missingFontsNote({ emoji: "system", cjk: "bundled" })).toBeNull();
		expect(missingFontsNote({ emoji: "missing", cjk: "system" })).toMatch(
			/^cards draw boxes for emoji — run npm run fonts:fallback/,
		);
		expect(missingFontsNote({ emoji: "missing", cjk: "missing" })).toContain("emoji and Chinese, Japanese or Korean");
	});
});

const FALLBACK = resolve(__dirname, "../../../assets/fonts/fallback");

/** The characters a WOFF2 font maps to a glyph, from its own `cmap`, with no font installed on the host. */
function woff2Characters(file: Buffer): Set<number> {
	const base128 = (at: number): [number, number] => {
		let value = 0;
		for (let index = 0; index < 5; index++) {
			const byte = file.readUInt8(at + index);
			value = value * 128 + (byte & 0x7f);
			if ((byte & 0x80) === 0) return [value, at + index + 1];
		}
		throw new Error("A WOFF2 length runs past five bytes");
	};

	// Known-table indices: 0 is cmap; glyf (10) and loca (11) are transformed at version 0, every other table above it.
	const tables: { cmap: boolean; length: number }[] = [];
	let at = 48;
	for (let index = 0; index < file.readUInt16BE(12); index++) {
		const flags = file.readUInt8(at);
		at += 1;
		const tag = flags & 0x3f;
		if (tag === 63) at += 4;
		const version = flags >> 6;
		let length: number;
		[length, at] = base128(at);
		if ([10, 11].includes(tag) ? version === 0 : version !== 0) [length, at] = base128(at);
		tables.push({ cmap: tag === 0, length });
	}

	const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20)));
	let offset = 0;
	for (const table of tables) {
		if (table.cmap) {
			const font = Buffer.alloc(28 + table.length);
			font.writeUInt32BE(0x00010000, 0);
			font.writeUInt16BE(1, 4);
			font.write("cmap", 12, "latin1");
			font.writeUInt32BE(28, 20);
			font.writeUInt32BE(table.length, 24);
			data.copy(font, 28, offset, offset + table.length);
			return fontCharacters(font);
		}
		offset += table.length;
	}
	throw new Error("The font has no cmap table");
}
