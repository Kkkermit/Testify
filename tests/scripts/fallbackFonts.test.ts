import { everydayCharacters, fontCharacters, toRanges } from "../../scripts/fallbackFonts";

const code = (text: string): number => text.codePointAt(0) ?? 0;

/** A font holding nothing but a cmap with one Unicode subtable, which is all `fontCharacters` reads. */
function fontWithCmap(platform: number, encoding: number, subtable: Buffer): Buffer {
	const header = Buffer.alloc(12 + 16);
	header.writeUInt32BE(0x00010000, 0);
	header.writeUInt16BE(1, 4);
	header.write("cmap", 12, "latin1");
	header.writeUInt32BE(header.length, 20);

	const cmap = Buffer.alloc(12);
	cmap.writeUInt16BE(1, 2);
	cmap.writeUInt16BE(platform, 4);
	cmap.writeUInt16BE(encoding, 6);
	cmap.writeUInt32BE(12, 8);
	return Buffer.concat([header, cmap, subtable]);
}

const words = (...values: number[]): Buffer => {
	const buffer = Buffer.alloc(values.length * 2);
	values.forEach((value, index) => buffer.writeUInt16BE(value & 0xffff, index * 2));
	return buffer;
};

describe("the characters each fallback font keeps", () => {
	const keep = everydayCharacters();

	it("keeps Japanese kana and kanji, Korean Hangul, and both Simplified and Traditional Chinese", () => {
		expect([..."あア日東京"].every((character) => keep.jp.has(code(character)))).toBe(true);
		expect([..."한국서울"].every((character) => keep.kr.has(code(character)))).toBe(true);
		expect([..."们东为丟佈"].every((character) => keep.sc.has(code(character)))).toBe(true);
	});

	/** KS X 1001's 2,350 syllables are the Hangul in everyday use, out of the 11,172 Unicode can write. */
	it("keeps the everyday Hangul syllables, nothing rarer and nothing but Hangul", () => {
		const syllables = [...keep.kr].filter((value) => value >= 0xac00 && value <= 0xd7a3);
		const jamo = [...keep.kr].filter((value) => value >= 0x3130 && value <= 0x318f);

		expect(syllables).toHaveLength(2350);
		expect(syllables.length + jamo.length).toBe(keep.kr.size);
		expect(keep.kr.has(code("똠"))).toBe(false);
	});

	it("keeps no ASCII, which the cards' own fonts draw, and no private-use character", () => {
		const all = [...keep.jp, ...keep.kr, ...keep.sc];

		expect(all.filter((value) => value < 0x80 || (value >= 0xe000 && value <= 0xf8ff))).toEqual([]);
	});
});

describe("toRanges", () => {
	it("writes characters as sorted hex runs, once each", () => {
		expect(toRanges([0x65e5, 0x3043, 0x3041, 0x3042, 0x30a1, 0x3042])).toBe("3041-3043,30a1,65e5");
		expect(toRanges([])).toBe("");
	});
});

describe("fontCharacters", () => {
	it("reads a format 12 cmap, leaving out what maps to no glyph", () => {
		const groups = [
			[0x41, 0x43, 1],
			[0x65e5, 0x65e5, 4],
			[0x20, 0x20, 0],
		];
		const subtable = Buffer.alloc(16 + groups.length * 12);
		subtable.writeUInt16BE(12, 0);
		subtable.writeUInt32BE(subtable.length, 4);
		subtable.writeUInt32BE(groups.length, 12);
		groups.forEach((group, index) =>
			group.forEach((value, at) => subtable.writeUInt32BE(value, 16 + index * 12 + at * 4)),
		);

		expect([...fontCharacters(fontWithCmap(3, 10, subtable))].sort((a, b) => a - b)).toEqual([
			0x41, 0x42, 0x43, 0x65e5,
		]);
	});

	/** Format 4 maps by a delta or through a glyph array, where a zero means no glyph whatever the delta. */
	it("reads a format 4 cmap by delta and through its glyph array", () => {
		const segments = 3;
		const subtable = Buffer.concat([
			words(4, 0, 0, segments * 2, 0, 0, 0),
			words(0x42, 0x3043, 0xffff),
			words(0),
			words(0x41, 0x3042, 0xffff),
			words(1 - 0x41, 3, 1),
			words(0, (segments - 1) * 2, 0),
			words(5, 0),
		]);

		expect([...fontCharacters(fontWithCmap(3, 1, subtable))].sort((a, b) => a - b)).toEqual([0x41, 0x42, 0x3042]);
	});

	it("refuses a font with no cmap", () => {
		const font = Buffer.alloc(28);
		font.writeUInt16BE(1, 4);
		font.write("glyf", 12, "latin1");

		expect(() => fontCharacters(font)).toThrow("no cmap");
	});
});
