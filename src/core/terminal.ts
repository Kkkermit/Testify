/** Colour, boxes and step lines for what a person reads in a terminal; logging stays in `logger.ts`. */

interface ColourTarget {
	isTTY?: boolean;
}

/** `NO_COLOR` wins, then `FORCE_COLOR`, which is how `npm run dev:all` keeps colour through its pipe, then a terminal. */
export function colourEnabled(
	stream: ColourTarget = process.stdout,
	env: Record<string, string | undefined> = process.env,
): boolean {
	if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
	if (env.FORCE_COLOR !== undefined) return env.FORCE_COLOR !== "0" && env.FORCE_COLOR !== "false";
	if (env.TERM === "dumb") return false;

	return stream.isTTY === true;
}

/**
 * Whether a person reads what is printed, so it is drawn for them, or a host collects it, which takes one JSON object a
 * line. A development bot is always read, even through `npm run dev:all`'s pipe; `mode` is unknown until the settings load.
 */
export function readByAPerson(mode?: string): boolean {
	return process.stdout.isTTY === true || (mode === undefined ? colourEnabled() : mode === "development");
}

const CODES = {
	bold: [1, 22],
	dim: [2, 22],
	italic: [3, 23],
	underline: [4, 24],
	red: [31, 39],
	green: [32, 39],
	yellow: [33, 39],
	blue: [34, 39],
	magenta: [35, 39],
	cyan: [36, 39],
	grey: [90, 39],
	pink: ["38;5;213", 39],
	orange: ["38;5;214", 39],
	onRed: [41, 49],
	onGreen: [42, 49],
	onYellow: [43, 49],
	onBlue: [44, 49],
	onMagenta: [45, 49],
} as const;

export type StyleName = keyof typeof CODES;
export type Paint = Record<StyleName, (text: string) => string>;

/** Every style as a function, which returns its input untouched when colour is off. */
export function painter(enabled: boolean = colourEnabled()): Paint {
	return Object.fromEntries(
		Object.entries(CODES).map(([name, [open, close]]) => [
			name,
			(text: string) => (enabled ? `\u001b[${String(open)}m${text}\u001b[${String(close)}m` : text),
		]),
	) as Paint;
}

// eslint-disable-next-line no-control-regex -- the escape character is exactly what this strips.
const ANSI = /\u001b\[[0-9;]*m/g;

const WIDE = /[\p{Emoji_Presentation}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const ZERO_WIDTH = /^(?:\p{M}|\u200d)$/u;

/** Columns a string takes once its colour codes are gone: emoji and CJK are two wide, arrows and ticks one. */
export function visibleWidth(text: string): number {
	let width = 0;
	for (const character of text.replace(ANSI, "")) {
		if (ZERO_WIDTH.test(character)) continue;
		width += WIDE.test(character) ? 2 : 1;
	}
	return width;
}

// A coloured phrase counts as one word, so a break never leaves its colour running into the box's edge.
// eslint-disable-next-line no-control-regex -- the escape character is exactly what this looks for.
const WORDS = /(\s*)((?:\u001b\[[0-9;]*m[^\u001b]*\u001b\[[0-9;]*m|\S)+)/g;

function wrap(line: string, width: number): string[] {
	if (visibleWidth(line) <= width) return [line];

	const indent = line.startsWith(" ") ? `${/^ */.exec(line)?.[0] ?? ""}  ` : "";
	const lines: string[] = [];
	let current = "";
	for (const [, gap = "", word = ""] of line.matchAll(WORDS)) {
		if (current !== "" && visibleWidth(current + gap + word) > width) {
			lines.push(current);
			current = indent + word;
		} else {
			current += gap + word;
		}
	}
	return [...lines, current];
}

export type Tone = "info" | "success" | "warning" | "error";

const TONE_STYLE: Record<Tone, StyleName> = { info: "cyan", success: "green", warning: "yellow", error: "red" };
const TONE_BADGE: Record<Tone, StyleName> = { info: "onBlue", success: "onGreen", warning: "onYellow", error: "onRed" };

const LINE_WIDTH = 74;

export function box(title: string, body: string[], tone: Tone, paint: Paint = painter()): string[] {
	const border = paint[TONE_STYLE[tone]];
	const wrapped = body.flatMap((line) => wrap(line, LINE_WIDTH));
	const width = Math.max(visibleWidth(title) + 4, ...wrapped.map(visibleWidth)) + 2;
	const rest = "─".repeat(Math.max(0, width - visibleWidth(title) - 3));
	const top =
		title === ""
			? border(`╭${"─".repeat(width)}╮`)
			: `${border("╭─ ")}${paint.bold(border(title))}${border(` ${rest}╮`)}`;

	return [
		top,
		border(`│${" ".repeat(width)}│`),
		...wrapped.map((line) => `${border("│")} ${line}${" ".repeat(width - visibleWidth(line) - 1)}${border("│")}`),
		border(`│${" ".repeat(width)}│`),
		border(`╰${"─".repeat(width)}╯`),
	];
}

export function badge(label: string, tone: Tone, paint: Paint = painter()): string {
	return paint.bold(paint[TONE_BADGE[tone]](` ${label} `));
}

export type StepState = "done" | "working" | "skipped" | "warning" | "failed";

const STEP_GLYPH: Record<StepState, [string, StyleName]> = {
	done: ["✔", "green"],
	working: ["◌", "cyan"],
	skipped: ["○", "grey"],
	warning: ["▲", "yellow"],
	failed: ["✖", "red"],
};

/** One line of start-up progress: a glyph, a fixed-width label, what happened and, dimmed, how long it took. */
export function stepLine(state: StepState, label: string, detail: string, ms?: number, paint = painter()): string {
	const [glyph, style] = STEP_GLYPH[state];
	const timing = ms === undefined ? "" : paint.dim(` ${formatMs(ms)}`);

	return `  ${paint[style](glyph)} ${paint.bold(label.padEnd(12))}${state === "failed" ? paint.red(detail) : detail}${timing}`;
}

export function formatMs(ms: number): string {
	return ms < 1_000 ? `${String(Math.round(ms))}ms` : `${(ms / 1_000).toFixed(1)}s`;
}
