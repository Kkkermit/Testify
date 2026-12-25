import { parseRange, parseWholeNumber } from "@lib/settings/settingsPanel.util";

describe("parseWholeNumber", () => {
	const bounds = { min: 5, max: 500 };

	/** Returned rather than thrown, so a form can report every bad field at once; an empty field is not zero. */
	it("refuses anything but a whole number inside the bounds, naming the field and the bounds", () => {
		const refused = ["lots", "4.5", "9000", ""].map((raw) => parseWholeNumber(raw, "Messages", bounds));
		const reasons = refused.map((result) => (result.ok ? null : result.reason));

		expect(reasons.filter((reason) => reason === null)).toEqual([]);
		expect(reasons[0]).toContain("Messages");
		expect(reasons[2]).toContain("500");
		expect(parseWholeNumber("1,000", "Messages", { min: 5, max: 5_000 })).toEqual({ ok: true, value: 1_000 });
	});
});

describe("parseRange", () => {
	const labels = { min: "Smallest", max: "Largest", order: "The smallest cannot be more than the largest." };
	const rangeBounds = { min: 1, max: 100 };

	/** Both halves are named at once, so somebody fixing the form does not find the second mistake on the next try. */
	it("names every field that is wrong, in order", () => {
		expect(parseRange({ min: "x", max: "500" }, labels, rangeBounds)).toEqual({
			ok: false,
			problems: ["**Smallest** has to be a whole number.", "**Largest** has to be between 1 and 100."],
		});
	});

	it("refuses a range that runs backwards, with the caller's own words", () => {
		expect(parseRange({ min: "9", max: "3" }, labels, rangeBounds)).toEqual({ ok: false, problems: [labels.order] });
		expect(parseRange({ min: "3", max: "3" }, labels, rangeBounds)).toEqual({ ok: true, min: 3, max: 3 });
	});
});
