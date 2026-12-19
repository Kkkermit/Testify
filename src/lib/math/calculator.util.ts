import { UserFacingError } from "@core/errors";

/**
 * The arithmetic `/calculate` evaluates: numbers, the operators and functions below, and nothing else. It parses as
 * mathjs 15 parsed, precedence, implicit multiplication and percentages included, so an expression a server already
 * used gives the same answer; mathjs itself was 17 MB, and its matrices, units and code paths had to be fenced off.
 */

// ── Tokens ───────────────────────────────────────────────────────────────────────────────────────────────────────────

type TokenType = "number" | "name" | "operator" | "end";

interface Token {
	type: TokenType;
	text: string;
}

const OPERATORS = new Set(["+", "-", "*", "/", "^", "%", "!", "(", ")", ","]);

/** Signs a phone keyboard offers, read as the operators they look like. */
const LOOKALIKES: Record<string, string> = { "×": "*", "÷": "/", "−": "-" };

const isDigit = (character: string): boolean => character >= "0" && character <= "9";
const isLetter = (character: string): boolean => /[A-Za-z_$\u00C0-\u02AF\u0370-\u03FF\u2100-\u214F]/.test(character);
/** A dot before `/`, `*` or `^` is one of mathjs's element-wise operators, never a decimal point. */
const isDecimalMark = (character: string, next: string): boolean =>
	character === "." && next !== "/" && next !== "*" && next !== "^";

const unreadable = (): UserFacingError =>
	new UserFacingError("I could not work that out. Check the syntax and try again.");

export function tokenize(expression: string): Token[] {
	const tokens: Token[] = [];
	const characters = [...expression];
	let index = 0;
	const at = (offset = 0): string => characters[index + offset] ?? "";

	while (index < characters.length) {
		const character = at();
		if (character === " " || character === "\t" || character === "\u00A0" || character === "\n") {
			index++;
			continue;
		}

		const operator = LOOKALIKES[character] ?? character;
		if (OPERATORS.has(operator)) {
			tokens.push({ type: "operator", text: operator });
			index++;
			continue;
		}

		if (isDigit(character) || character === ".") {
			let text = "";
			if (character === ".") {
				text += character;
				index++;
				if (!isDigit(at())) throw unreadable();
			} else {
				while (isDigit(at())) text += characters[index++];
				if (isDecimalMark(at(), at(1))) text += characters[index++];
			}
			while (isDigit(at())) text += characters[index++];
			if ((at() === "e" || at() === "E") && (isDigit(at(1)) || at(1) === "-" || at(1) === "+")) {
				text += characters[index++];
				if (at() === "+" || at() === "-") text += characters[index++];
				if (!isDigit(at())) throw unreadable();
				while (isDigit(at())) text += characters[index++];
				if (isDecimalMark(at(), at(1))) throw unreadable();
			} else if ((at() === "e" || at() === "E") && isDecimalMark(at(1), at(2))) {
				throw unreadable();
			}
			tokens.push({ type: "number", text });
			continue;
		}

		if (isLetter(character)) {
			let text = "";
			while (isLetter(at()) || isDigit(at())) text += characters[index++];
			tokens.push({ type: text === "mod" ? "operator" : "name", text });
			continue;
		}

		throw unreadable();
	}

	tokens.push({ type: "end", text: "" });
	return tokens;
}

// ── The tree ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type CalculatorNode =
	| { kind: "number"; value: number }
	| { kind: "name"; name: string }
	| { kind: "group"; inner: CalculatorNode }
	| { kind: "negate" | "plus" | "factorial" | "percent"; argument: CalculatorNode }
	| { kind: "binary"; operator: "+" | "-" | "*" | "/" | "mod" | "^"; left: CalculatorNode; right: CalculatorNode }
	| { kind: "call"; name: string; args: CalculatorNode[] };

/**
 * A recursive-descent parser following mathjs's own levels, lowest first: add and subtract, multiply, divide and
 * modulus, implicit multiplication, its `1/2x` rule, percentages, unary signs, powers, then factorials.
 */
class Parser {
	private position = 0;
	/**
	 * What parsing a unary from each position gave, and where it stopped. `50%` is told from `50 % 3` by parsing ahead
	 * and backing up, and without this `1%(1%(1%(…` parsed every level twice: mathjs took seconds at 80 characters,
	 * doubling with each level, on the thread every shard shares.
	 */
	private readonly unaries = new Map<
		number,
		{ node: CalculatorNode; end: number } | { error: UserFacingError; end: number }
	>();

	constructor(private readonly tokens: Token[]) {}

	parse(): CalculatorNode {
		const node = this.addSubtract();
		if (this.peek().type !== "end") throw unreadable();
		return node;
	}

	/** A call rather than a getter, so TypeScript does not narrow one token's type across `advance()`. */
	private peek(): Token {
		return this.tokens[this.position] ?? { type: "end", text: "" };
	}

	private advance(): void {
		this.position++;
	}

	private addSubtract(): CalculatorNode {
		let node = this.multiplyDivide();
		while (this.peek().text === "+" || this.peek().text === "-") {
			const operator = this.peek().text === "-" ? "-" : "+";
			this.advance();
			const right = this.multiplyDivide();
			// `100 + 10%` is a hundred and ten per cent of a hundred, as a calculator's percent key works it.
			node = {
				kind: "binary",
				operator,
				left: node,
				right: right.kind === "percent" ? { kind: "binary", operator: "*", left: node, right } : right,
			};
		}
		return node;
	}

	private multiplyDivide(): CalculatorNode {
		let node = this.implicit();
		for (;;) {
			const text = this.peek().text;
			if (text !== "*" && text !== "/" && text !== "%" && text !== "mod") return node;
			this.advance();
			const operator = text === "%" ? "mod" : text;
			node = { kind: "binary", operator, left: node, right: this.implicit() };
		}
	}

	/** `2pi`, `2(3)` and `(1+2)(3+4)`, but not `2 3`: a number is multiplied in only after a name, a group or a `!`. */
	private implicit(): CalculatorNode {
		let node = this.fraction();
		let last = node;
		for (;;) {
			const numberFollows =
				this.peek().type === "number" && last.kind !== "number" && (!isOperation(last) || last.kind === "factorial");
			if (this.peek().type !== "name" && !numberFollows && this.peek().text !== "(") return node;
			last = this.fraction();
			node = { kind: "binary", operator: "*", left: node, right: last };
		}
	}

	/** mathjs's rule 2: `1/2x` is half of x, a fraction written before what it multiplies. */
	private fraction(): CalculatorNode {
		let node = this.percentage();
		let last = node;
		while (this.peek().text === "/" && isSignedNumber(last)) {
			const before = this.position;
			this.advance();
			if (this.peek().type !== "number") {
				this.position = before;
				return node;
			}
			const afterSlash = this.position;
			this.advance();
			const fractionCloses = this.peek().type !== "name" && this.peek().text !== "(";
			this.position = fractionCloses ? before : afterSlash;
			if (fractionCloses) return node;
			last = this.percentage();
			node = { kind: "binary", operator: "/", left: node, right: last };
		}
		return node;
	}

	/** `50%` is a percentage when nothing that could be a value follows; otherwise `%` is the remainder. */
	private percentage(): CalculatorNode {
		const node = this.unary();
		if (this.peek().text !== "%") return node;
		const before = this.position;
		this.advance();
		try {
			this.unary();
			this.position = before;
			return node;
		} catch (error) {
			if (!(error instanceof UserFacingError)) throw error;
			return { kind: "percent", argument: node };
		}
	}

	private unary(): CalculatorNode {
		const start = this.position;
		const known = this.unaries.get(start);
		if (known !== undefined) {
			this.position = known.end;
			if ("error" in known) throw known.error;
			return known.node;
		}
		try {
			const node = this.signed();
			this.unaries.set(start, { node, end: this.position });
			return node;
		} catch (error) {
			if (error instanceof UserFacingError) this.unaries.set(start, { error, end: this.position });
			throw error;
		}
	}

	private signed(): CalculatorNode {
		const text = this.peek().text;
		if (text === "-" || text === "+") {
			this.advance();
			return { kind: text === "-" ? "negate" : "plus", argument: this.unary() };
		}
		return this.power();
	}

	/** Right-associative, and the exponent may carry its own sign: `2^-3`. */
	private power(): CalculatorNode {
		const node = this.factorial();
		if (this.peek().text !== "^") return node;
		this.advance();
		return { kind: "binary", operator: "^", left: node, right: this.unary() };
	}

	private factorial(): CalculatorNode {
		let node = this.primary();
		while (this.peek().text === "!") {
			this.advance();
			node = { kind: "factorial", argument: node };
		}
		return node;
	}

	private primary(): CalculatorNode {
		const token = this.peek();

		if (token.type === "number") {
			this.advance();
			return { kind: "number", value: Number(token.text) };
		}

		// `mod` is an operator between values and a function before brackets, as mathjs reads it.
		if (token.type === "name" || token.text === "mod") {
			this.advance();
			if (this.peek().text !== "(") return { kind: "name", name: token.text };
			this.advance();
			const args: CalculatorNode[] = [];
			if (this.peek().text !== ")") {
				args.push(this.addSubtract());
				while (this.peek().text === ",") {
					this.advance();
					args.push(this.addSubtract());
				}
			}
			if (this.peek().text !== ")") throw unreadable();
			this.advance();
			return { kind: "call", name: token.text, args };
		}

		if (token.text === "(") {
			this.advance();
			const inner = this.addSubtract();
			if (this.peek().text !== ")") throw unreadable();
			this.advance();
			return { kind: "group", inner };
		}

		throw unreadable();
	}
}

const isOperation = (node: CalculatorNode): boolean =>
	node.kind === "binary" ||
	node.kind === "negate" ||
	node.kind === "plus" ||
	node.kind === "factorial" ||
	node.kind === "percent";

const isSignedNumber = (node: CalculatorNode): boolean =>
	node.kind === "number" || ((node.kind === "negate" || node.kind === "plus") && node.argument.kind === "number");

export function parseExpression(expression: string): CalculatorNode {
	return new Parser(tokenize(expression)).parse();
}

// ── Numbers as mathjs works them ─────────────────────────────────────────────────────────────────────────────────────

/** mathjs's tolerances, which decide when `floor` and `round` treat 2.9999999999999996 as 3. */
const RELATIVE_TOLERANCE = 1e-12;
const ABSOLUTE_TOLERANCE = 1e-15;

/** Combinations and permutations are counted out a step at a time, on the thread every shard shares. */
export const COUNTING_LIMIT = 100_000;

const isInteger = (value: number): boolean => Number.isFinite(value) && value === Math.round(value);

function nearlyEqual(a: number, b: number): boolean {
	if (Number.isNaN(a) || Number.isNaN(b)) return false;
	if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
	if (a === b) return true;
	return Math.abs(a - b) <= Math.max(RELATIVE_TOLERANCE * Math.max(Math.abs(a), Math.abs(b)), ABSOLUTE_TOLERANCE);
}

interface Digits {
	sign: string;
	coefficients: number[];
	exponent: number;
}

function splitNumber(value: number): Digits {
	const match = /^(-?)(\d+\.?\d*)(e([+-]?\d+))?$/.exec(String(value).toLowerCase());
	if (match === null) throw new Error(`Cannot split ${String(value)} into digits.`);
	const digits = match[2] ?? "0";
	const dot = digits.indexOf(".");
	let exponent = Number.parseFloat(match[4] ?? "0") + (dot === -1 ? digits.length - 1 : dot - 1);
	const coefficients = digits
		.replace(".", "")
		.replace(/^0*/, (zeros) => {
			exponent -= zeros.length;
			return "";
		})
		.replace(/0*$/, "")
		.split("")
		.map(Number);
	if (coefficients.length === 0) {
		coefficients.push(0);
		exponent++;
	}
	return { sign: match[1] ?? "", coefficients, exponent };
}

/** Rounds the digits to `precision` significant figures, half away from zero, as a decimal string would. */
function roundDigits(split: Digits, precision: number): Digits {
	const rounded = { ...split, coefficients: [...split.coefficients] };
	const digits = rounded.coefficients;
	let wanted = precision;
	while (wanted <= 0) {
		digits.unshift(0);
		rounded.exponent++;
		wanted++;
	}
	if (digits.length > wanted) {
		const removed = digits.splice(wanted, digits.length - wanted);
		if ((removed[0] ?? 0) >= 5) {
			let index = wanted - 1;
			digits[index] = (digits[index] ?? 0) + 1;
			while (digits[index] === 10) {
				digits.pop();
				if (index === 0) {
					digits.unshift(0);
					rounded.exponent++;
					index++;
				}
				index--;
				digits[index] = (digits[index] ?? 0) + 1;
			}
		}
	}
	return rounded;
}

const zeros = (length: number): number[] => Array.from({ length: Math.max(0, length) }, () => 0);

function toFixed(value: number, decimals: number): string {
	if (!Number.isFinite(value)) return String(value);
	const split = splitNumber(value);
	const rounded = roundDigits(split, split.exponent + 1 + decimals);
	let digits: (number | string)[] = rounded.coefficients;
	let point = rounded.exponent + 1;
	if (digits.length < point + decimals) digits = digits.concat(zeros(point + decimals - digits.length));
	if (point < 0) {
		digits = zeros(-point + 1).concat(digits as number[]);
		point = 1;
	}
	if (point < digits.length) digits.splice(point, 0, point === 0 ? "0." : ".");
	return rounded.sign + digits.join("");
}

function roundTo(value: number, decimals = 0): number {
	if (!isInteger(decimals) || decimals < 0 || decimals > 15) {
		throw new UserFacingError("I round to a whole number of decimal places, from 0 to 15.");
	}
	return Number.parseFloat(toFixed(value, decimals));
}

/** `round`, nudged to the nearest 12th decimal first, so 0.1 + 0.2 rounds as the 0.3 it was meant to be. */
function round(value: number, decimals = 0): number {
	if (decimals >= 12) return roundTo(value, decimals);
	const nudged = roundTo(value, 12);
	return roundTo(nearlyEqual(value, nudged) ? nudged : value, decimals);
}

function floor(value: number): number {
	const down = Math.floor(value);
	const nearest = round(value);
	if (down === nearest) return down;
	return nearlyEqual(value, nearest) && !nearlyEqual(value, down) ? nearest : down;
}

function ceil(value: number): number {
	const up = Math.ceil(value);
	const nearest = round(value);
	if (up === nearest) return up;
	return nearlyEqual(value, nearest) && !nearlyEqual(value, up) ? nearest : up;
}

/** The product of every whole number from `from` to `to`, split in halves so rounding stays even. */
function product(from: number, to: number): number {
	if (to < from) return 1;
	if (to === from) return to;
	const half = (to + from) >> 1;
	return product(from, half) * product(half + 1, to);
}

const LANCZOS_G = 4.7421875;
/** Lanczos' coefficients for g = 4.7421875, as mathjs has them, each written as the double it rounds to. */
const LANCZOS = [
	0.9999999999999971, 57.15623566586292, -59.59796035547549, 14.136097974741746, -0.4919138160976202,
	0.00003399464998481189, 0.00004652362892704858, -0.00009837447530487956, 0.0001580887032249125,
	-0.00021026444172410488, 0.00021743961811521265, -0.0001643181065367639, 0.00008441822398385275,
	-0.000026190838401581408, 0.0000036899182659531625,
];

/** The gamma function, exact for whole numbers and by Lanczos' approximation between them. */
function gamma(n: number): number {
	if (isInteger(n)) {
		if (n <= 0) return Number.isFinite(n) ? Infinity : Number.NaN;
		if (n > 171) return Infinity;
		return product(1, n - 1);
	}
	if (n < 0.5) return Math.PI / (Math.sin(Math.PI * n) * gamma(1 - n));
	if (n >= 171.35) return Infinity;
	if (n > 85) {
		const n2 = n * n;
		const n3 = n2 * n;
		const n4 = n3 * n;
		const n5 = n4 * n;
		return (
			Math.sqrt((2 * Math.PI) / n) *
			Math.pow(n / Math.E, n) *
			(1 +
				1 / (12 * n) +
				1 / (288 * n2) -
				139 / (51_840 * n3) -
				571 / (2_488_320 * n4) +
				163_879 / (209_018_880 * n5) +
				5_246_819 / (75_246_796_800 * n5 * n))
		);
	}
	const shifted = n - 1;
	let sum = LANCZOS[0] ?? 0;
	for (let index = 1; index < LANCZOS.length; index++) sum += (LANCZOS[index] ?? 0) / (shifted + index);
	const t = shifted + LANCZOS_G + 0.5;
	return Math.sqrt(2 * Math.PI) * Math.pow(t, shifted + 0.5) * Math.exp(-t) * sum;
}

function factorial(n: number): number {
	if (n < 0) throw new UserFacingError("A factorial needs a number that is not negative.");
	return gamma(n + 1);
}

function withinCountingLimit(...args: number[]): void {
	if (!args.every((arg) => Math.abs(arg) <= COUNTING_LIMIT)) {
		throw new UserFacingError(
			`I work out combinations and permutations of numbers up to ${COUNTING_LIMIT.toLocaleString("en-GB")}.`,
		);
	}
}

function counted(...args: number[]): void {
	withinCountingLimit(...args);
	if (!args.every((arg) => isInteger(arg) && arg >= 0)) {
		throw new UserFacingError("Combinations and permutations need whole numbers that are not negative.");
	}
}

function combinations(n: number, k: number): number {
	counted(n, k);
	if (k > n) throw new UserFacingError("Choosing more than there are to choose from has no answer.");
	const rest = n - k;
	let answer = 1;
	let divisor = 2;
	const lastDivisor = Math.min(k, rest);
	for (let numerator = Math.max(k, rest) + 1; numerator <= n; ++numerator) {
		answer *= numerator;
		while (divisor <= lastDivisor && answer % divisor === 0) {
			answer /= divisor;
			++divisor;
		}
	}
	if (divisor <= lastDivisor) answer /= product(divisor, lastDivisor);
	return answer;
}

function permutations(n: number, k?: number): number {
	if (k === undefined) {
		withinCountingLimit(n);
		return factorial(n);
	}
	counted(n, k);
	if (k > n) throw new UserFacingError("Arranging more than there are to arrange has no answer.");
	return product(n - k + 1, n);
}

function wholeNumbers(name: string, values: number[]): void {
	if (!values.every(isInteger)) throw new UserFacingError(`\`${name}\` works on whole numbers.`);
}

function mod(x: number, y: number): number {
	return y === 0 ? x : x - y * floor(x / y);
}

/** Euclid's algorithm with the floored `mod`, which is what decides the answer for numbers past 2^53. */
function gcd(a: number, b: number): number {
	wholeNumbers("gcd", [a, b]);
	let x = a;
	let y = b;
	while (y !== 0) [x, y] = [y, mod(x, y)];
	return Math.abs(x);
}

/** With JavaScript's own remainder rather than `mod`, as mathjs works it. */
function lcm(a: number, b: number): number {
	wholeNumbers("lcm", [a, b]);
	if (a === 0 || b === 0) return 0;
	const productOf = a * b;
	let x = a;
	let y = b;
	while (y !== 0) [x, y] = [y, x % y];
	return Math.abs(productOf / x);
}

function power(x: number, y: number): number {
	if ((x * x < 1 && y === Infinity) || (x * x > 1 && y === -Infinity)) return 0;
	return Math.pow(x, y);
}

function nthRoot(a: number, rootGiven = 2): number {
	const inverse = rootGiven < 0;
	const root = Math.abs(rootGiven);
	if (root === 0) throw new UserFacingError("A root of zero has no answer.");
	if (a < 0 && root % 2 !== 1) throw new UserFacingError("An even root of a negative number has no real answer.");
	if (a === 0) return inverse ? Infinity : 0;
	if (!Number.isFinite(a)) return inverse ? 0 : a;
	const magnitude = Math.pow(Math.abs(a), 1 / root);
	const signed = a < 0 ? -magnitude : magnitude;
	return inverse ? 1 / signed : signed;
}

/** Scaled by the largest value, so no square overflows on the way to a finite answer. */
function hypot(...values: number[]): number {
	let result = 0;
	let largest = 0;
	for (const given of values) {
		const value = Math.abs(given);
		if (largest < value && !nearlyEqual(largest, value)) {
			result = result * (largest / value) * (largest / value) + 1;
			largest = value;
		} else {
			result += value > 0 && !nearlyEqual(value, 0) ? (value / largest) * (value / largest) : value;
		}
	}
	return largest * Math.sqrt(result);
}

function median(...values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1
		? (sorted[middle] ?? Number.NaN)
		: ((sorted[middle - 1] ?? Number.NaN) + (sorted[middle] ?? Number.NaN)) / 2;
}

// ── Names ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** mathjs's constants, `π` for those who type it, and `deg` so `sin(30 deg)` still reads as degrees. */
const CONSTANTS: Record<string, number> = {
	pi: Math.PI,
	PI: Math.PI,
	π: Math.PI,
	e: Math.E,
	E: Math.E,
	tau: 2 * Math.PI,
	phi: (1 + Math.sqrt(5)) / 2,
	Infinity,
	LN2: Math.LN2,
	LN10: Math.LN10,
	LOG2E: Math.LOG2E,
	LOG10E: Math.LOG10E,
	SQRT1_2: Math.SQRT1_2,
	SQRT2: Math.SQRT2,
	deg: Math.PI / 180,
	rad: 1,
};

interface CalculatorFunction {
	/** The fewest and most arguments it takes; `Infinity` for a list of any length. */
	arity: [number, number];
	run: (...args: number[]) => number;
}

const one = (run: (x: number) => number): CalculatorFunction => ({ arity: [1, 1], run: (x = 0) => run(x) });
const list = (least: number, run: (...values: number[]) => number): CalculatorFunction => ({
	arity: [least, Infinity],
	run,
});
const pairwise = (run: (a: number, b: number) => number): CalculatorFunction =>
	list(2, (...values) => values.slice(1).reduce((result, value) => run(result, value), values[0] ?? 0));

export const CALCULATOR_FUNCTIONS: Record<string, CalculatorFunction> = {
	abs: one(Math.abs),
	acos: one(Math.acos),
	acosh: one(Math.acosh),
	asin: one(Math.asin),
	asinh: one(Math.asinh),
	atan: one(Math.atan),
	atan2: { arity: [2, 2], run: (y = 0, x = 0) => Math.atan2(y, x) },
	atanh: one(Math.atanh),
	cbrt: one(Math.cbrt),
	ceil: one(ceil),
	combinations: { arity: [2, 2], run: (n = 0, k = 0) => combinations(n, k) },
	cos: one(Math.cos),
	cosh: one(Math.cosh),
	cube: one((x) => x * x * x),
	exp: one(Math.exp),
	factorial: one(factorial),
	fix: one((x) => (x > 0 ? floor(x) : ceil(x))),
	floor: one(floor),
	gcd: pairwise(gcd),
	hypot: list(1, hypot),
	lcm: pairwise(lcm),
	log: {
		arity: [1, 2],
		run: (x = 0, base?: number) => (base === undefined ? Math.log(x) : Math.log(x) / Math.log(base)),
	},
	log10: one(Math.log10),
	log2: one(Math.log2),
	max: list(1, (...values) => Math.max(...values)),
	mean: list(1, (...values) => values.reduce((sum, value) => sum + value, 0) / values.length),
	median: list(1, median),
	min: list(1, (...values) => Math.min(...values)),
	mod: { arity: [2, 2], run: (x = 0, y = 0) => mod(x, y) },
	nthRoot: { arity: [1, 2], run: (a = 0, root?: number) => nthRoot(a, root) },
	permutations: { arity: [1, 2], run: (n = 0, k?: number) => permutations(n, k) },
	round: { arity: [1, 2], run: (x = 0, decimals?: number) => round(x, decimals) },
	sign: one(Math.sign),
	sin: one(Math.sin),
	sinh: one(Math.sinh),
	sqrt: one(Math.sqrt),
	square: one((x) => x * x),
	tan: one(Math.tan),
	tanh: one(Math.tanh),
};

// ── Evaluation ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every step is checked, so a square root of a negative number fails where it happens rather than vanishing inside a `max`. */
function evaluateNode(node: CalculatorNode): number {
	const value = evaluateStep(node);
	// mathjs answered these with complex numbers; a real-number calculator has nothing to show.
	if (Number.isNaN(value)) throw new UserFacingError("That has no answer in real numbers.");
	return value;
}

function evaluateStep(node: CalculatorNode): number {
	switch (node.kind) {
		case "number":
			return node.value;
		case "group":
			return evaluateNode(node.inner);
		case "negate":
			return -evaluateNode(node.argument);
		case "plus":
			return evaluateNode(node.argument);
		case "factorial":
			return factorial(evaluateNode(node.argument));
		case "percent":
			return evaluateNode(node.argument) / 100;
		case "name": {
			const value = Object.hasOwn(CONSTANTS, node.name) ? CONSTANTS[node.name] : undefined;
			if (value === undefined) throw new UserFacingError(`I do not know what \`${node.name.slice(0, 40)}\` is.`);
			return value;
		}
		case "call": {
			const fn = Object.hasOwn(CALCULATOR_FUNCTIONS, node.name) ? CALCULATOR_FUNCTIONS[node.name] : undefined;
			if (fn === undefined) {
				throw new UserFacingError(`I will not evaluate \`${node.name.slice(0, 40)}\` — this is a calculator.`);
			}
			const [least, most] = fn.arity;
			if (node.args.length < least || node.args.length > most) {
				throw new UserFacingError(`\`${node.name}\` takes ${describeArity(least, most)}.`);
			}
			return fn.run(...node.args.map(evaluateNode));
		}
		case "binary": {
			const left = evaluateNode(node.left);
			const right = evaluateNode(node.right);
			switch (node.operator) {
				case "+":
					return left + right;
				case "-":
					return left - right;
				case "*":
					return left * right;
				case "/":
					return left / right;
				case "mod":
					return mod(left, right);
				case "^":
					return power(left, right);
			}
		}
	}
}

function describeArity(least: number, most: number): string {
	const count = (n: number): string => `${String(n)} ${n === 1 ? "number" : "numbers"}`;
	if (most === Infinity) return `at least ${count(least)}`;
	return least === most ? count(least) : `${count(least)} or ${count(most)}`;
}

/** Evaluates `expression`, refusing anything this calculator does not do with a reason the person can act on. */
export function calculate(expression: string): number {
	return evaluateNode(parseExpression(expression));
}

/**
 * `value` to 14 significant figures with trailing zeros dropped, in plain digits between `10^lower` and `10^upper`
 * and in exponent form outside them, as mathjs formats a number.
 */
export function formatResult(
	value: number,
	{ lower = -7, upper = 15 }: { lower?: number; upper?: number } = {},
): string {
	if (value === Infinity) return "Infinity";
	if (value === -Infinity) return "-Infinity";
	const precision = 14;
	const rounded = roundDigits(splitNumber(value), precision);

	let text: string;
	if (rounded.exponent < lower || rounded.exponent >= upper) {
		const digits = [...rounded.coefficients, ...zeros(precision - rounded.coefficients.length)];
		const [first = 0, ...rest] = digits;
		text = `${rounded.sign}${String(first)}${rest.length > 0 ? `.${rest.join("")}` : ""}e${rounded.exponent >= 0 ? "+" : ""}${String(rounded.exponent)}`;
	} else {
		let digits: (number | string)[] = [...rounded.coefficients, ...zeros(precision - rounded.coefficients.length)];
		digits = digits.concat(zeros(rounded.exponent - digits.length + 1));
		digits = zeros(-rounded.exponent).concat(digits as number[]);
		const point = Math.max(rounded.exponent, 0);
		if (point < digits.length - 1) digits.splice(point + 1, 0, ".");
		text = rounded.sign + digits.join("");
	}

	return text.replace(/((\.\d*?)(0+))($|e)/, (_match, _whole, kept: string, _zeros, end: string) =>
		kept === "." ? end : kept + end,
	);
}
