import { existsSync, readdirSync, readFileSync } from "node:fs";
import { type SKRSContext2D } from "@napi-rs/canvas";
import { assetPath } from "@core/paths";
import { createCanvas, globalFonts } from "@lib/canvas/native.util";
import { type CardFontSource } from "@testify/shared";

/** Text on a card, in bundled fonts, falling back character by character to whatever the host has installed. */

export const SANS = "Card Sans";
export const DISPLAY = "Card Display";

type Family = typeof SANS | typeof DISPLAY;
type Weight = 500 | 600 | 700;

export interface TextStyle {
	size: number;
	colour: string;
	weight?: Weight;
	family?: Family;
}

interface DrawOptions extends TextStyle {
	align?: "left" | "center" | "right";
	/** Past this width the text shrinks towards `minSize`, then ends in an ellipsis. */
	maxWidth?: number;
	minSize?: number;
	/** Drawn under the fill, so the text keeps its shape on a busy background. */
	outline?: { colour: string; width: number };
}

/** Each bundled file covers one script, so a family is a chain of them. */
const BUNDLED: Record<Family, string[]> = {
	[SANS]: [SANS, `${SANS} Ext`, `${SANS} Cyrillic`],
	[DISPLAY]: [DISPLAY, `${DISPLAY} Ext`, SANS, `${SANS} Ext`, `${SANS} Cyrillic`],
};

const FILE_FAMILIES: [RegExp, string][] = [
	[/^inter-latin-\d+/, SANS],
	[/^inter-latin-ext-\d+/, `${SANS} Ext`],
	[/^inter-cyrillic-\d+/, `${SANS} Cyrillic`],
	[/^space-grotesk-latin-\d+/, DISPLAY],
	[/^space-grotesk-latin-ext-\d+/, `${DISPLAY} Ext`],
];

// Colour emoji first for pictographs, so a heart is drawn as an emoji rather than as a symbol-font outline.
const EMOJI_FONTS = ["Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", "Twemoji Mozilla"];
const SYSTEM_FONTS = [
	"Segoe UI",
	"Segoe UI Symbol",
	"Yu Gothic UI",
	"Meiryo",
	"Malgun Gothic",
	"Microsoft YaHei",
	"Nirmala UI",
	"Hiragino Sans",
	"PingFang SC",
	"Apple SD Gothic Neo",
	"Noto Sans",
	"Noto Sans CJK JP",
	"Noto Sans JP",
	"IPAGothic",
	"WenQuanYi Zen Hei",
	"DejaVu Sans",
	"FreeSans",
	"Arial Unicode MS",
	"Unifont",
];

let registered = false;
let hostFonts: { emoji: string[]; other: string[] } | null = null;

/**
 * Emoji, Chinese, Japanese and Korean fonts for a host with none, as one built from source rather than the `Dockerfile`
 * is; each loads only when a card draws a character it holds. `npm run fonts:fallback` writes the folder.
 */
interface FallbackFont {
	family: string;
	path: string;
	registered: boolean;
}

type Ranges = [start: number, end: number][];

interface Fallback {
	emoji: FallbackFont | null;
	/** In the order they are tried, each with the sorted ranges of the characters it draws; no two share one. */
	languages: { font: FallbackFont; ranges: Ranges }[];
}

interface FallbackManifest {
	emoji: { family: string; file: string };
	languages: { family: string; file: string; ranges: string }[];
}

let fallback: Fallback | null = null;

function parseRanges(ranges: string): Ranges {
	return ranges
		.split(",")
		.flatMap((part): Ranges => {
			const [from = "", to] = part.split("-");
			const start = Number.parseInt(from, 16);
			const end = to === undefined ? start : Number.parseInt(to, 16);
			return Number.isNaN(start) || Number.isNaN(end) ? [] : [[start, end]];
		})
		.sort((a, b) => a[0] - b[0]);
}

export function readFallback(directory = assetPath("fonts", "fallback")): Fallback {
	const font = (family: string, file: string): FallbackFont | null => {
		const path = `${directory}/${file}`;
		return existsSync(path) ? { family, path, registered: false } : null;
	};

	try {
		const manifest = JSON.parse(readFileSync(`${directory}/manifest.json`, "utf8")) as FallbackManifest;
		return {
			emoji: font(manifest.emoji.family, manifest.emoji.file),
			languages: manifest.languages.flatMap((entry) => {
				const found = font(entry.family, entry.file);
				return found === null ? [] : [{ font: found, ranges: parseRanges(entry.ranges) }];
			}),
		};
	} catch {
		return { emoji: null, languages: [] };
	}
}

function fallbackFonts(): Fallback {
	fallback ??= readFallback();
	return fallback;
}

function holds(ranges: Ranges, code: number): boolean {
	let low = 0;
	let high = ranges.length - 1;
	while (low <= high) {
		const middle = (low + high) >> 1;
		const [start, end] = ranges[middle]!;
		if (code < start) high = middle - 1;
		else if (code > end) low = middle + 1;
		else return true;
	}
	return false;
}

function loaded(font: FallbackFont): string {
	if (!font.registered) {
		globalFonts().registerFromPath(font.path, font.family);
		font.registered = true;
	}
	return font.family;
}

/** The bundled families that can draw a cluster, in the order to try them, each loaded only once it is reached. */
export function* fallbackFamilies(cluster: string, fonts: Fallback = fallbackFonts()): Generator<string> {
	if (EMOJI.test(cluster)) {
		if (fonts.emoji !== null) yield loaded(fonts.emoji);
		return;
	}

	const offered = new Set<FallbackFont>();
	for (const point of cluster) {
		if (shapes(point)) continue;
		const code = point.codePointAt(0) ?? 0;
		for (const { font, ranges } of fonts.languages) {
			if (offered.has(font) || !holds(ranges, code)) continue;
			offered.add(font);
			yield loaded(font);
		}
	}
}

function firstDrawn(families: Iterable<string>, drawn: (family: string) => boolean): string | undefined {
	for (const family of families) if (drawn(family)) return family;
	return undefined;
}

/** Registers the bundled fonts once; a missing folder leaves the system fonts to do the work. */
function registerCardFonts(directory = assetPath("fonts")): void {
	if (registered) return;
	registered = true;

	let files: string[];
	try {
		files = readdirSync(directory).filter((file) => file.endsWith(".woff2"));
	} catch {
		return;
	}

	for (const file of files) {
		// The longest pattern wins, so `latin-ext` is not read as `latin`.
		const match = FILE_FAMILIES.filter(([pattern]) => pattern.test(file)).sort(
			(a, b) => b[0].source.length - a[0].source.length,
		)[0];
		if (match !== undefined) globalFonts().registerFromPath(`${directory}/${file}`, match[1]);
	}
}

function systemFonts(): { emoji: string[]; other: string[] } {
	hostFonts ??= {
		emoji: EMOJI_FONTS.filter((family) => globalFonts().has(family)),
		other: SYSTEM_FONTS.filter((family) => globalFonts().has(family)),
	};
	return hostFonts;
}

/** What a user sees as one character — a flag or a family emoji is one cluster of several code points. */
export function clusters(text: string): string[] {
	return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((part) => part.segment);
}

/** Joiners, variation selectors and tag characters shape their neighbours and have no glyph of their own. */
function shapes(point: string): boolean {
	const code = point.codePointAt(0) ?? 0;
	return code === 0x200d || code === 0xfe0e || code === 0xfe0f || (code >= 0xe0020 && code <= 0xe007f);
}

/** Flags, keycaps and anything asking for emoji presentation belong to an emoji font before a symbol font. */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3|\ufe0f/u;

function fontString(family: string, size: number, weight: Weight): string {
	return `${weight} ${size}px "${family}"`;
}

/** Every family a character was tried in is remembered, and names bring new characters for ever, so it is capped. */
export const COVERAGE_KEPT = 50_000;

const coverage = new Map<string, boolean>();
const missingGlyph = new Map<string, string>();

function signature(ctx: SKRSContext2D, text: string): string {
	const metrics = ctx.measureText(text);
	return [
		metrics.width,
		metrics.actualBoundingBoxLeft,
		metrics.actualBoundingBoxRight,
		metrics.actualBoundingBoxAscent,
		metrics.actualBoundingBoxDescent,
	]
		.map((value) => value.toFixed(2))
		.join(",");
}

/** A character the font lacks measures exactly like U+FFFF, which no font draws. */
export function fontCovers(ctx: SKRSContext2D, family: string, cluster: string): boolean {
	const key = `${family}\u0000${cluster}`;
	const known = coverage.get(key);
	if (known !== undefined) return known;

	ctx.save();
	ctx.font = fontString(family, 48, 500);
	let missing = missingGlyph.get(family);
	if (missing === undefined) {
		missing = signature(ctx, "￿");
		missingGlyph.set(family, missing);
	}

	const found = [...cluster].filter((point) => !shapes(point)).every((point) => signature(ctx, point) !== missing);
	ctx.restore();

	if (coverage.size >= COVERAGE_KEPT) coverage.clear();
	coverage.set(key, found);
	return found;
}

interface Run {
	text: string;
	family: string;
}

/** Groups neighbouring characters that the same font can draw, trying the bundled chain before the system's. */
export function textRuns(
	text: string,
	family: Family,
	covers: (family: string, cluster: string) => boolean,
	system: { emoji: string[]; other: string[] },
	bundled: (cluster: string) => Iterable<string> = () => [],
): Run[] {
	const runs: Run[] = [];

	for (const cluster of clusters(text)) {
		const emoji = EMOJI.test(cluster);
		const first = emoji ? system.emoji : [...BUNDLED[family], ...system.other];
		const last = emoji ? [...BUNDLED[family], ...system.other] : system.emoji;
		const drawn = (candidate: string): boolean => covers(candidate, cluster);
		// The bundled fallback is asked only where the system's fonts leave a gap, so a host with them never loads it.
		const chosen = first.find(drawn) ?? firstDrawn(bundled(cluster), drawn) ?? last.find(drawn) ?? family;
		const previous = runs.at(-1);

		if (previous?.family === chosen) previous.text += cluster;
		else runs.push({ text: cluster, family: chosen });
	}

	return runs;
}

function layout(ctx: SKRSContext2D, text: string, style: TextStyle, size: number): (Run & { width: number })[] {
	registerCardFonts();
	const weight = style.weight ?? 500;
	const runs = textRuns(
		text,
		style.family ?? SANS,
		(family, cluster) => fontCovers(ctx, family, cluster),
		systemFonts(),
		(cluster) => fallbackFamilies(cluster),
	);

	return runs.map((run) => {
		ctx.font = fontString(run.family, size, weight);
		return { ...run, width: ctx.measureText(run.text).width };
	});
}

function totalWidth(runs: { width: number }[]): number {
	return runs.reduce((sum, run) => sum + run.width, 0);
}

export function measureText(ctx: SKRSContext2D, text: string, style: TextStyle): number {
	ctx.save();
	const width = totalWidth(layout(ctx, text, style, style.size));
	ctx.restore();
	return width;
}

/** Cuts whole characters off the end until the text and an ellipsis fit. */
function ellipsize(ctx: SKRSContext2D, text: string, style: TextStyle, size: number, maxWidth: number): string {
	const parts = clusters(text);

	for (let keep = parts.length; keep > 0; keep -= 1) {
		const candidate = `${parts.slice(0, keep).join("").trimEnd()}…`;
		if (totalWidth(layout(ctx, candidate, style, size)) <= maxWidth) return candidate;
	}

	return "…";
}

/** A word wider than the line, such as a sentence in Japanese, in pieces that fit it. */
function fitWord(ctx: SKRSContext2D, word: string, style: TextStyle, maxWidth: number): string[] {
	if (measureText(ctx, word, style) <= maxWidth) return [word];

	const pieces: string[] = [];
	let piece = "";
	for (const cluster of clusters(word)) {
		if (piece !== "" && measureText(ctx, piece + cluster, style) > maxWidth) {
			pieces.push(piece);
			piece = "";
		}
		piece += cluster;
	}
	return [...pieces, piece];
}

/** Wraps at spaces to at most `maxLines`, ending the last line in an ellipsis when anything was left out. */
export function wrapLines(
	ctx: SKRSContext2D,
	text: string,
	style: TextStyle,
	maxWidth: number,
	maxLines = Number.POSITIVE_INFINITY,
): string[] {
	const words = text
		.split(/\s+/)
		.filter((word) => word !== "")
		.flatMap((word) => fitWord(ctx, word, style, maxWidth));
	const lines: string[] = [];
	let current = "";

	for (const word of words) {
		const candidate = current === "" ? word : `${current} ${word}`;
		if (current === "" || measureText(ctx, candidate, style) <= maxWidth) {
			current = candidate;
			continue;
		}

		lines.push(current);
		current = word;
		if (lines.length === maxLines) break;
	}

	if (lines.length < maxLines && current !== "") lines.push(current);

	const clipped = lines.join(" ").length < words.join(" ").length;
	const last = lines.at(-1);
	if (last !== undefined && (clipped || measureText(ctx, last, style) > maxWidth)) {
		const shown = clipped ? `${last}…` : last;
		lines[lines.length - 1] =
			measureText(ctx, shown, style) <= maxWidth ? shown : ellipsize(ctx, last, style, style.size, maxWidth);
	}

	return lines;
}

/** Draws text at a middle baseline and returns the width it took. */
export function drawText(ctx: SKRSContext2D, text: string, x: number, y: number, options: DrawOptions): number {
	ctx.save();
	const weight = options.weight ?? 500;
	let size = options.size;
	let runs = layout(ctx, text, options, size);

	if (options.maxWidth !== undefined) {
		const floor = options.minSize ?? size;
		while (totalWidth(runs) > options.maxWidth && size > floor) {
			size -= 1;
			runs = layout(ctx, text, options, size);
		}
		if (totalWidth(runs) > options.maxWidth) {
			runs = layout(ctx, ellipsize(ctx, text, options, size, options.maxWidth), options, size);
		}
	}

	const width = totalWidth(runs);
	let cursor = options.align === "right" ? x - width : options.align === "center" ? x - width / 2 : x;

	ctx.textAlign = "left";
	ctx.textBaseline = "middle";
	ctx.fillStyle = options.colour;
	for (const run of runs) {
		ctx.font = fontString(run.family, size, weight);
		if (options.outline !== undefined) {
			ctx.lineJoin = "round";
			ctx.lineWidth = options.outline.width;
			ctx.strokeStyle = options.outline.colour;
			ctx.strokeText(run.text, cursor, y);
		}
		ctx.fillText(run.text, cursor, y);
		cursor += run.width;
	}

	ctx.restore();
	return width;
}

/** Characters only a Chinese, a Japanese and a Korean font draw, so finding all three means all three are there. */
const CJK_PROBES = ["们", "日本", "한"];

interface CardFonts {
	emoji: CardFontSource;
	cjk: CardFontSource;
}

/** Where each kind of character comes from, given what the host's own fonts draw and what the bot carries. */
export function fontSources(installed: { emoji: boolean; cjk: boolean }, fonts: Fallback): CardFonts {
	return {
		emoji: installed.emoji ? "system" : fonts.emoji === null ? "missing" : "bundled",
		cjk: installed.cjk ? "system" : fonts.languages.length === 0 ? "missing" : "bundled",
	};
}

let status: CardFonts | null = null;

/** Where the cards' emoji and Chinese, Japanese and Korean come from on this host, for the start-up report and console. */
export function cardFontStatus(): CardFonts {
	// The host's fonts do not change while the bot runs, so this is worked out once.
	if (status !== null) return status;

	registerCardFonts();
	const ctx = createCanvas(1, 1).getContext("2d");
	const { emoji, other } = systemFonts();
	const systemDraws = (probe: string): boolean => [...other, ...emoji].some((family) => fontCovers(ctx, family, probe));

	status = fontSources({ emoji: emoji.length > 0, cjk: CJK_PROBES.every(systemDraws) }, fallbackFonts());
	return status;
}

/** The start-up report's warning when cards would draw boxes; null when every kind of character has a font. */
export function missingFontsNote(fonts: CardFonts): string | null {
	const missing = [
		...(fonts.emoji === "missing" ? ["emoji"] : []),
		...(fonts.cjk === "missing" ? ["Chinese, Japanese or Korean"] : []),
	];
	if (missing.length === 0) return null;
	return `cards draw boxes for ${missing.join(" and ")} — run npm run fonts:fallback, or install the fonts the Dockerfile does`;
}
