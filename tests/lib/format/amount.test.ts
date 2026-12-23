import { UserFacingError } from "@core/errors";
import { resolveAmount } from "@lib/format/amount.util";

/** `/deposit 500`, `/deposit half`, `/deposit all` all come through here. */
describe("resolveAmount", () => {
	/** A plain number passes through; the repository decides atomically whether it can be afforded. */
	it("passes a plain number through without checking the balance", () => {
		expect(resolveAmount("2000", 1_000)).toBe(2_000);
	});

	/** Reading only the digits at the front deposited 5 for "5k" and 1 for "1e9". */
	it("refuses anything it would have to guess at, rather than moving a different amount", () => {
		for (const input of ["0", "-5", "banana", "", "5k", "1.5", "1e9", "50.5%", "100abc", "NaN", "Infinity", "٥٠"]) {
			expect(() => resolveAmount(input, 1_000)).toThrow(UserFacingError);
		}
		expect(resolveAmount(" 2,500 ", 1_000)).toBe(2_500);
		expect(resolveAmount("1 000", 1_000)).toBe(1_000);
	});

	it("refuses anything when the balance is empty", () => {
		expect(() => resolveAmount("all", 0)).toThrow(UserFacingError);
	});
});
