import { formatLength } from "@/lib/intl";

/** A ten-second timeout was listed as lasting 0 minutes. */
it("writes a length in the largest unit it divides into whole", () => {
	const seconds = [10, 90, 3_600, 5_400, 43_200, 604_800];

	expect(seconds.map((length) => formatLength(length * 1_000))).toEqual([
		"10 seconds",
		"90 seconds",
		"1 hour",
		"90 minutes",
		"12 hours",
		"7 days",
	]);
});
