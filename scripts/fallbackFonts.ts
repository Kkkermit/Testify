import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/**
 * Writes `assets/fonts/fallback/`: the emoji and the Chinese, Japanese and Korean fonts the cards fall back to on a host
 * with none installed, such as one that builds from source rather than from the `Dockerfile`. Each font is cut down to
 * the characters in everyday use, its country's standard set, and leaves out what a font before it already draws.
 * Everything is read from npm at pinned versions, so the registry's integrity check covers every byte; the subsetter is
 * installed into a temporary folder, so it is never a dependency of the bot.
 */

export const FALLBACK_DIRECTORY = resolve(__dirname, "..", "assets", "fonts", "fallback");
export const MANIFEST_FILE = "manifest.json";

const SUBSETTER = "subset-font@2.10.0";

const EMOJI = { spec: "twemoji-colr-font@15.0.3", file: "twemoji.woff2", licence: "LICENSE-Twemoji.txt" };

/** The three Noto fonts share one licence, so it is written once. */
const NOTO_LICENCE = "OFL-NotoSansCJK.txt";

export interface FallbackManifest {
	/** The packages every file came from. */
	from: string[];
	emoji: { family: string; file: string };
	/** Tried in this order. `ranges` is every character the font draws, as hex, such as `65e5,65e7-65e9`. */
	languages: { family: string; file: string; ranges: string }[];
}

const span = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index);

const isPrivateUse = (code: number): boolean => code >= 0xe000 && code <= 0xf8ff;

/** Every character a double-byte national standard encodes, read through the WHATWG decoder for its encoding. */
function encoded(encoding: string, leads: number[], trails: number[]): Set<number> {
	const decoder = new TextDecoder(encoding, { fatal: true });
	const found = new Set<number>();
	for (const lead of leads) {
		for (const trail of trails) {
			try {
				const text = decoder.decode(Uint8Array.of(lead, trail));
				const code = text.codePointAt(0);
				if (code !== undefined && [...text].length === 1 && code > 0x7f && !isPrivateUse(code)) found.add(code);
			} catch {
				// A byte pair the standard leaves empty.
			}
		}
	}
	return found;
}

const ROW = span(0xa1, 0xfe);

/** Punctuation, symbols and full-width forms the national sets leave out but names are written with. */
const SYMBOLS = [...span(0x2000, 0x2bff), ...span(0x3000, 0x30ff), ...span(0x3200, 0x33ff), ...span(0xff00, 0xffef)];

/**
 * The characters each language keeps: JIS X 0208 for Japanese, the Hangul of KS X 1001 for Korean, and GB2312 with
 * Big5's common Traditional characters for Chinese.
 */
export function everydayCharacters(): Record<"jp" | "kr" | "sc", Set<number>> {
	const hangul = [...encoded("euc-kr", ROW, ROW)].filter(
		(code) => (code >= 0xac00 && code <= 0xd7a3) || (code >= 0x3130 && code <= 0x318f),
	);
	const gb2312 = encoded("gbk", [...span(0xa1, 0xa9), ...span(0xb0, 0xf7)], ROW);
	const big5 = encoded("big5", span(0xa4, 0xc6), [...span(0x40, 0x7e), ...ROW]);

	return {
		jp: new Set([...encoded("euc-jp", ROW, ROW), ...SYMBOLS]),
		kr: new Set(hangul),
		sc: new Set([...gb2312, ...big5, ...SYMBOLS]),
	};
}

/** The characters a TrueType or OpenType font maps to a glyph, from its Unicode cmap (format 12, else format 4). */
export function fontCharacters(font: Buffer): Set<number> {
	let cmap = -1;
	for (let table = 0; table < font.readUInt16BE(4); table += 1) {
		const record = 12 + table * 16;
		if (font.toString("latin1", record, record + 4) === "cmap") cmap = font.readUInt32BE(record + 8);
	}
	if (cmap < 0) throw new Error("The font has no cmap table");

	const subtables = new Map<string, number>();
	for (let index = 0; index < font.readUInt16BE(cmap + 2); index += 1) {
		const record = cmap + 4 + index * 8;
		const id = `${String(font.readUInt16BE(record))},${String(font.readUInt16BE(record + 2))}`;
		subtables.set(id, cmap + font.readUInt32BE(record + 4));
	}

	const found = new Set<number>();
	const full = subtables.get("3,10") ?? subtables.get("0,4");
	if (full !== undefined && font.readUInt16BE(full) === 12) {
		for (let group = 0; group < font.readUInt32BE(full + 12); group += 1) {
			const at = full + 16 + group * 12;
			const [start, end, glyph] = [font.readUInt32BE(at), font.readUInt32BE(at + 4), font.readUInt32BE(at + 8)];
			for (let code = start; code <= end; code += 1) if (glyph + code - start !== 0) found.add(code);
		}
		return found;
	}

	const basic = subtables.get("3,1") ?? subtables.get("0,3");
	if (basic === undefined || font.readUInt16BE(basic) !== 4) throw new Error("The font has no Unicode cmap");
	const segments = font.readUInt16BE(basic + 6) / 2;
	const ends = basic + 14;
	const starts = ends + segments * 2 + 2;
	const deltas = starts + segments * 2;
	const rangeOffsets = deltas + segments * 2;
	for (let segment = 0; segment < segments; segment += 1) {
		const [start, end] = [font.readUInt16BE(starts + segment * 2), font.readUInt16BE(ends + segment * 2)];
		const delta = font.readInt16BE(deltas + segment * 2);
		const rangeOffset = font.readUInt16BE(rangeOffsets + segment * 2);
		for (let code = start; code <= end && code !== 0xffff; code += 1) {
			let glyph = code;
			if (rangeOffset !== 0) {
				glyph = font.readUInt16BE(rangeOffsets + segment * 2 + rangeOffset + (code - start) * 2);
				if (glyph === 0) continue;
			}
			if (((glyph + delta) & 0xffff) !== 0) found.add(code);
		}
	}
	return found;
}

/** Characters as the manifest's sorted hex ranges, such as `3041-3096,30a1`. */
export function toRanges(characters: Iterable<number>): string {
	const sorted = [...new Set(characters)].sort((a, b) => a - b);
	const ranges: string[] = [];
	let index = 0;
	while (index < sorted.length) {
		const start = sorted[index]!;
		let end = start;
		while (sorted[index + 1] === end + 1) {
			end += 1;
			index += 1;
		}
		index += 1;
		ranges.push(start === end ? start.toString(16) : `${start.toString(16)}-${end.toString(16)}`);
	}
	return ranges.join(",");
}

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const shell = process.platform === "win32";

/** Downloads one package from npm and extracts only the files asked for, returning the package's root. */
function unpack(spec: string, into: string, files: string[]): string {
	const packed = JSON.parse(
		execFileSync(npm, ["pack", spec, "--json", "--pack-destination", into], { encoding: "utf8", shell }),
	) as { filename: string }[];
	const tarball = packed[0]?.filename;
	if (tarball === undefined) throw new Error(`npm pack ${spec} gave no file`);

	const folder = join(into, tarball.replace(/\.tgz$/, ""));
	mkdirSync(folder);
	execFileSync("tar", ["-xzf", join(into, tarball), "-C", folder, ...files.map((file) => `package/${file}`)]);
	rmSync(join(into, tarball));
	return join(folder, "package");
}

type Subset = (font: Buffer, text: string, options: { targetFormat: "woff2" }) => Promise<Buffer>;

function installSubsetter(into: string): Subset {
	const folder = join(into, "subsetter");
	mkdirSync(folder);
	execFileSync(
		npm,
		["install", SUBSETTER, "--prefix", folder, "--no-save", "--no-audit", "--no-fund", "--ignore-scripts"],
		{ stdio: "ignore", shell },
	);
	return createRequire(join(folder, "index.js"))("subset-font") as Subset;
}

async function writeFallback(): Promise<void> {
	const work = mkdtempSync(join(tmpdir(), "testify-fonts-"));
	try {
		const subset = installSubsetter(work);
		const keep = everydayCharacters();
		const languages = [
			{ name: "JP", spec: "@expo-google-fonts/noto-sans-jp@0.4.4", keep: keep.jp },
			{ name: "KR", spec: "@expo-google-fonts/noto-sans-kr@0.4.4", keep: keep.kr },
			{ name: "SC", spec: "@expo-google-fonts/noto-sans-sc@0.4.4", keep: keep.sc },
		];

		rmSync(FALLBACK_DIRECTORY, { recursive: true, force: true });
		mkdirSync(FALLBACK_DIRECTORY, { recursive: true });
		const manifest: FallbackManifest = {
			from: [...languages.map((language) => language.spec), EMOJI.spec, SUBSETTER],
			emoji: { family: "Card Emoji", file: EMOJI.file },
			languages: [],
		};

		// Japanese first, then Korean's Hangul, then the Chinese characters neither has.
		const drawnBefore = new Set<number>();
		let licence: string | null = null;
		for (const language of languages) {
			const ttf = `500Medium/NotoSans${language.name}_500Medium.ttf`;
			const root = unpack(language.spec, work, [ttf, "LICENSE_FONT"]);
			const font = readFileSync(join(root, ttf));
			const wanted = [...fontCharacters(font)].filter((code) => language.keep.has(code) && !drawnBefore.has(code));

			const file = `noto-sans-${language.name.toLowerCase()}.woff2`;
			const trimmed = await subset(font, String.fromCodePoint(...wanted), { targetFormat: "woff2" });
			writeFileSync(join(FALLBACK_DIRECTORY, file), trimmed);
			const terms = readFileSync(join(root, "LICENSE_FONT"), "utf8");
			if (licence !== null && terms !== licence) {
				throw new Error(`${language.spec} has a licence of its own; write it beside the others`);
			}
			licence = terms;
			manifest.languages.push({ family: `Card ${language.name}`, file, ranges: toRanges(wanted) });
			for (const code of wanted) drawnBefore.add(code);
		}

		writeFileSync(join(FALLBACK_DIRECTORY, NOTO_LICENCE), licence ?? "", "utf8");

		const emoji = unpack(EMOJI.spec, work, [EMOJI.file, "LICENSE"]);
		copyFileSync(join(emoji, EMOJI.file), join(FALLBACK_DIRECTORY, EMOJI.file));
		copyFileSync(join(emoji, "LICENSE"), join(FALLBACK_DIRECTORY, EMOJI.licence));

		writeFileSync(join(FALLBACK_DIRECTORY, MANIFEST_FILE), `${JSON.stringify(manifest)}\n`, "utf8");
		console.log(`Wrote ${String(manifest.languages.length + 1)} fonts and ${MANIFEST_FILE} to assets/fonts/fallback.`);
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
}

if (require.main === module) {
	writeFallback().catch((error: unknown) => {
		console.error(error);
		process.exit(1);
	});
}
