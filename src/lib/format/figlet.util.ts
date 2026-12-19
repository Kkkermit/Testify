import { readFileSync } from "node:fs";
import { assetPath } from "@core/paths";

/**
 * A FIGlet renderer for the one font `/fun ascii` draws in, ported from figlet.js 1.13's default layout so the output
 * is the same art it drew before. The figlet package carried 332 fonts, twice over, to use this one, so only the
 * layout this font asks for is drawn: controlled smushing across, by rules 1 to 4, and down, by rules 1 to 5.
 */

interface FigFont {
	hardBlank: string;
	height: number;
	glyphs: Map<number, string[]>;
}

/** The Standard font's full-layout value: the smushing rules above, and no others. */
const STANDARD_LAYOUT = 24_463;

/** The characters every FIGfont draws, in file order, before the ones it tags with a code. */
const REQUIRED = [...Array.from({ length: 95 }, (_, index) => 32 + index), 196, 214, 220, 228, 246, 252, 223];

/** A row ends with one end mark, the last row with two, and some fonts leave spaces after them. */
function withoutEndMark(row: string, last: boolean): string {
	const mark =
		row
			.trim()
			.slice(-1)
			.replace(/[.*+?^${}()|[\]\\]/, "\\$&") || "@";
	return row.replace(new RegExp(last ? `${mark}${mark}?\\s*$` : `${mark}\\s*$`), "");
}

/** Reads a FIGfont's header and glyphs, refusing one laid out other than the way this renderer draws. */
export function parseFigFont(data: string): FigFont {
	const lines = data.replace(/\r\n?/g, "\n").split("\n");
	const header = (lines.shift() ?? "").split(" ");
	const hardBlank = header[0]?.slice(5, 6) ?? "";
	const height = Number.parseInt(header[1] ?? "", 10);
	const comments = Number.parseInt(header[5] ?? "", 10);

	if (hardBlank.length !== 1 || !(height >= 1) || !(comments >= 0)) {
		throw new Error("This is not a FIGfont this renderer reads.");
	}
	if (Number.parseInt(header[7] ?? "", 10) !== STANDARD_LAYOUT) {
		throw new Error("The font smushes by rules this renderer does not draw.");
	}

	lines.splice(0, comments);
	const glyphs = new Map<number, string[]>();
	const take = (code: number): void => {
		const rows = lines.splice(0, height);
		glyphs.set(
			code,
			Array.from({ length: height }, (_, row) => withoutEndMark(rows[row] ?? "", row === height - 1)),
		);
	};

	for (const code of REQUIRED) {
		if (lines.length === 0) break;
		take(code);
	}
	while (lines.length > 0) {
		const tag = (lines.shift() ?? "").trim();
		if (tag === "") break;
		const code = tag.split(" ")[0] ?? "";
		const parsed = /^-?0x[0-9a-f]+$/i.test(code)
			? Number.parseInt(code, 16)
			: /^-?0[0-7]+$/.test(code)
				? Number.parseInt(code, 8)
				: /^-?[0-9]+$/.test(code)
					? Number.parseInt(code, 10)
					: Number.NaN;
		if (Number.isNaN(parsed) || parsed === -1) throw new Error(`The font tags a character as ${code}.`);
		take(parsed);
	}

	return { hardBlank, height, glyphs };
}

// ── The smushing rules, as the FIGfont specification numbers them ────────────────────────────────────────────────────

const UNDERSCORE_JOINS = "|/\\[]{}()<>";
const HIERARCHY = "| /\\ [] {} () <>";
const PAIRS = "[] {} ()";

/** Rule 2: an underscore gives way to a border character. */
function underscore(left: string, right: string): string | null {
	if (left === "_" && UNDERSCORE_JOINS.includes(right)) return right;
	if (right === "_" && UNDERSCORE_JOINS.includes(left)) return left;
	return null;
}

/** Rule 3: of two border characters from different classes, the later class wins. */
function hierarchy(left: string, right: string): string | null {
	const a = HIERARCHY.indexOf(left);
	const b = HIERARCHY.indexOf(right);
	if (a === -1 || b === -1 || a === b || Math.abs(a - b) === 1) return null;
	return HIERARCHY.charAt(Math.max(a, b));
}

/** Rule 4: facing brackets of one kind become a bar. */
function pair(left: string, right: string): string | null {
	const a = PAIRS.indexOf(left);
	const b = PAIRS.indexOf(right);
	return a !== -1 && b !== -1 && Math.abs(a - b) <= 1 ? "|" : null;
}

/** Rule 1, equal characters other than the hardblank, then rules 2 to 4. */
function horizontalRule(font: FigFont, left: string, right: string): string | null {
	return (
		(left === right && left !== font.hardBlank ? left : null) ??
		underscore(left, right) ??
		hierarchy(left, right) ??
		pair(left, right)
	);
}

/** A blank gives way to the other character; where neither is blank, the right-hand one wins. */
function overlay(left: string, right: string): string {
	return right === " " || right === "" ? left : right;
}

// ── Horizontal: one character after another ─────────────────────────────────────────────────────────────────────────

/** How many columns `right` can slide into `left` on one row before two characters collide that no rule merges. */
function overlapOf(font: FigFont, left: string, right: string): number {
	if (left.length === 0) return 0;
	let distance = 1;

	while (distance <= left.length) {
		const tail = left.substring(left.length - distance);
		const reach = Math.min(distance, right.length);
		let touched = false;
		for (let index = 0; index < reach; index++) {
			const a = tail.charAt(index);
			const b = right.charAt(index);
			if (a === " " || b === " ") continue;
			touched = true;
			if (horizontalRule(font, a, b) === null) return Math.min(left.length, distance - 1);
		}
		if (touched) break;
		distance++;
	}

	return Math.min(left.length, distance);
}

function joinHorizontally(font: FigFont, left: string[], right: string[], overlap: number): string[] {
	return left.map((row, line) => {
		const next = right[line] ?? "";
		const start = Math.max(0, row.length - overlap);
		const tail = row.substring(start, start + overlap);
		let merged = "";
		for (let index = 0; index < overlap; index++) {
			const a = index < row.length ? tail.charAt(index) : " ";
			const b = index < next.length ? next.charAt(index) : " ";
			merged += a !== " " && b !== " " ? (horizontalRule(font, a, b) ?? overlay(a, b)) : overlay(a, b);
		}
		return (
			row.slice(0, Math.max(0, row.length - overlap)) + merged + (overlap >= next.length ? "" : next.substring(overlap))
		);
	});
}

const widthOf = (block: string[]): number => Math.max(...block.map((row) => row.length));

/** One line of text as art, or nothing when the font draws none of its characters. */
function drawLine(font: FigFont, text: string): string[] | null {
	let block: string[] = Array.from({ length: font.height }, () => "");

	for (const character of text) {
		const glyph = font.glyphs.get(character.codePointAt(0) ?? -1);
		if (glyph === undefined) continue;
		const overlap = Math.min(...block.map((row, line) => overlapOf(font, row, glyph[line] ?? "")));
		block = joinHorizontally(font, block, glyph, overlap);
	}

	const shown = block.map((row) => row.split(font.hardBlank).join(" "));
	if (widthOf(shown) > 0) return shown;
	return text === "" ? Array.from({ length: font.height }, () => "") : null;
}

// ── Vertical: one line of text under another ─────────────────────────────────────────────────────────────────────────

/** Rule 1, equal characters, then rules 2 and 3 as across, then rule 4: a dash over an underscore makes `=`. */
function verticalRule(upper: string, lower: string): string | null {
	return (
		(upper === lower ? upper : null) ??
		underscore(upper, lower) ??
		hierarchy(upper, lower) ??
		((upper === "-" && lower === "_") || (upper === "_" && lower === "-") ? "=" : null)
	);
}

type Fit = "valid" | "end" | "invalid";

function rowsFit(upper: string, lower: string): Fit {
	const length = Math.min(upper.length, lower.length);
	if (length === 0) return "invalid";
	let ends = false;

	for (let index = 0; index < length; index++) {
		const a = upper.charAt(index);
		const b = lower.charAt(index);
		if (a === " " || b === " ") continue;
		if (a === "|" && b === "|") continue;
		ends = true;
		if (verticalRule(a, b) === null) return "invalid";
	}

	return ends ? "end" : "valid";
}

function verticalOverlap(upper: string[], lower: string[]): number {
	const most = upper.length;
	let distance = 1;

	while (distance <= most) {
		const bottom = upper.slice(Math.max(0, upper.length - distance));
		const top = lower.slice(0, Math.min(most, distance));
		let result: Fit | "" = "";
		for (let index = 0; index < top.length; index++) {
			const fit = rowsFit(bottom[index] ?? "", top[index] ?? "");
			if (fit === "invalid") {
				result = fit;
				break;
			}
			if (fit === "end") result = fit;
			else if (result === "") result = "valid";
		}
		if (result === "invalid") {
			distance--;
			break;
		}
		if (result === "end") break;
		if (result === "valid") distance++;
	}

	return Math.min(most, distance);
}

function mergeRows(upper: string, lower: string): string {
	let merged = "";
	for (let index = 0; index < Math.min(upper.length, lower.length); index++) {
		const a = upper.charAt(index);
		const b = lower.charAt(index);
		merged += a !== " " && b !== " " ? (verticalRule(a, b) ?? overlay(a, b)) : overlay(a, b);
	}
	return merged;
}

/** Pads the narrower block, measured by its first row as FIGlet measures it, so the two line up. */
function joinVertically(upper: string[], lower: string[]): string[] {
	const difference = (upper[0]?.length ?? 0) - (lower[0]?.length ?? 0);
	const pad = (block: string[], spaces: number): string[] => block.map((row) => row + " ".repeat(spaces));
	const above = difference < 0 ? pad(upper, -difference) : upper;
	const below = difference > 0 ? pad(lower, difference) : lower;
	const overlap = verticalOverlap(above, below);
	const kept = above.slice(0, Math.max(0, above.length - overlap));
	const shared = above
		.slice(Math.max(0, above.length - overlap))
		.map((row, index) => (index >= below.length ? row : mergeRows(row, below[index] ?? "")));

	return [...kept, ...shared, ...below.slice(Math.min(overlap, below.length))];
}

// ── The font this bot draws in ───────────────────────────────────────────────────────────────────────────────────────

let standard: FigFont | undefined;

function standardFont(): FigFont {
	standard ??= parseFigFont(readFileSync(assetPath("figlet", "standard.flf"), "utf8"));
	return standard;
}

/** `text` in the Standard font, lines stacked as FIGlet stacks them; empty when the font draws none of it. */
export function figletText(text: string, font: FigFont = standardFont()): string {
	const blocks = text
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.flatMap((line) => {
			const block = drawLine(font, line);
			return block === null ? [] : [block];
		});

	const [first, ...rest] = blocks;
	if (first === undefined) return "";
	return rest.reduce((art, block) => joinVertically(art, block), first).join("\n");
}
