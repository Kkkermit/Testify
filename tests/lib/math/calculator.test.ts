import { readFileSync } from "node:fs";
import { join } from "node:path";
import { UserFacingError } from "@core/errors";
import { CALCULATOR_FUNCTIONS, calculate, formatResult } from "@lib/math/calculator.util";

/** What `/calculate` answered with mathjs 15, recorded before it was replaced, formatted as mathjs formatted it. */
const recorded = JSON.parse(readFileSync(join(__dirname, "calculator.cases.json"), "utf8")) as [string, string][];
const asMathjsShowed = (expression: string): string => formatResult(calculate(expression), { lower: -3, upper: 5 });

const refusal = (expression: string): string => {
	try {
		calculate(expression);
	} catch (error) {
		if (error instanceof UserFacingError) return error.message;
		throw error;
	}
	return "";
};

describe("calculate", () => {
	it("has recorded answers to compare, so a broken fixture cannot pass vacuously", () => {
		expect(recorded.length).toBeGreaterThan(250);
	});

	/** A server that used `/calculate` before gets the same answer, precedence and rounding included. */
	it("answers as mathjs answered", () => {
		const different = recorded
			.map(([expression, answer]) => [expression, answer, asMathjsShowed(expression)])
			.filter(([, answer, mine]) => answer !== mine);

		expect(different).toEqual([]);
	});

	it("reads implicit multiplication, fractions and percentages the way mathjs did", () => {
		expect(calculate("6/2(1+2)")).toBe(9);
		expect(calculate("1/2 pi")).toBeCloseTo(Math.PI / 2);
		expect(calculate("100 + 10%")).toBeCloseTo(110);
		expect(calculate("50% + 3")).toBe(2);
		expect(calculate("-2^2")).toBe(-4);
		expect(calculate("2^3^2")).toBe(512);
		expect(calculate("sin(30 deg)")).toBeCloseTo(0.5);
		expect(calculate("mod(7, 3)")).toBe(1);
	});

	it("reads the signs a phone keyboard offers", () => {
		expect([calculate("2 × 3"), calculate("6 ÷ 2"), calculate("5 − 3"), calculate("2π")]).toEqual([
			6,
			3,
			2,
			2 * Math.PI,
		]);
	});

	/** mathjs answered these with complex numbers, units, matrices or text, none of which a calculator reply shows. */
	it("refuses anything that is not real-number arithmetic, saying why", () => {
		expect(refusal("sqrt(-1)")).toMatch(/real numbers/);
		expect(refusal("0/0")).toMatch(/real numbers/);
		expect(refusal("x + 1")).toMatch(/`x`/);
		expect(refusal("sin(1, 2)")).toMatch(/takes 1 number/);
		expect(["5 cm to inch", "[1, 2, 3]", "2 > 1", '"a"', "a = 5", "1:1e9", "2 ? 3 : 4"].map(refusal)).not.toContain("");
	});

	/** The functions mathjs could be made to build matrices or run code with never had a name here to call. */
	it("refuses every builder and escape route by name", () => {
		const escapes = [
			"zeros",
			"ones",
			"range",
			"concat",
			"matrix",
			"import",
			"evaluate",
			"parse",
			"createUnit",
			"config",
		];

		expect(escapes.filter((name) => Object.hasOwn(CALCULATOR_FUNCTIONS, name))).toEqual([]);
		expect(refusal("sqrt(16) + zeros(2, 2)")).toMatch(/`zeros`/);
		expect(refusal("constructor(1)")).toMatch(/`constructor`/);
		expect(refusal("toString")).toMatch(/`toString`/);
	});

	/** mathjs took 2.4 seconds on 81 characters of this, doubling with each level, on the thread every shard shares. */
	it("parses nested percentages in a moment", () => {
		// 23 levels, so losing the memo fails here in about a second rather than hanging the suite.
		const nested = `${"1%(".repeat(23)}1${")".repeat(23)}`;
		const started = performance.now();

		calculate(nested);

		expect(performance.now() - started).toBeLessThan(500);
	});

	it("counts combinations and permutations only up to its limit", () => {
		expect(calculate("combinations(10, 3)")).toBe(120);
		expect(refusal("combinations(200000, 100000)")).toMatch(/up to 100,000/);
		expect(refusal("permutations(2.5, 1)")).toMatch(/whole numbers/);
	});
});

describe("formatResult", () => {
	it("shows plain digits up to 15 figures, and an exponent past them or below a ten-millionth", () => {
		expect([2 ** 20, 123_456, 0.0001, 0.1 + 0.2, 1e15, 1e-8, -2.5].map((value) => formatResult(value))).toEqual([
			"1048576",
			"123456",
			"0.0001",
			"0.3",
			"1e+15",
			"1e-8",
			"-2.5",
		]);
	});

	it("rounds to 14 significant figures", () => {
		expect(formatResult(1 / 3)).toBe("0.33333333333333");
		expect(formatResult(Infinity)).toBe("Infinity");
	});
});
