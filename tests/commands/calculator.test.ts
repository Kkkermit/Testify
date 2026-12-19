import calculate from "@commands/community/calculator.command";
import { UserFacingError } from "@core/errors";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

async function sent(expression: string): Promise<string> {
	const interaction = createMockInteraction({ options: { expression } });
	await calculate.run?.(interaction, createMockClient());
	return JSON.stringify(interaction.sent[0]);
}

const refused = async (expression: string): Promise<boolean> =>
	sent(expression).then(
		() => false,
		(error: unknown) => error instanceof UserFacingError,
	);

it("works an expression out and shows the result", async () => {
	expect(await sent("2 + 2 * 3")).toContain("```\\n8\\n```");
});

/** mathjs showed `1.048576e+6`; a calculator shows the number. */
it("shows a large whole number in plain digits", async () => {
	expect(await sent("2^20")).toContain("```\\n1048576\\n```");
});

/**
 * Combinations and permutations are counted out a step at a time on the thread every shard shares, so
 * `combinations(1e15, 5e14)` froze the whole bot for good.
 */
it("works out combinations and permutations only for numbers it can count out at once", async () => {
	expect(await sent("combinations(10, 3)")).toContain("```\\n120\\n```");
	expect(await sent("permutations(5, 2)")).toContain("```\\n20\\n```");
	expect(await Promise.all(["combinations(200000, 100000)", "permutations(200000, 150000)"].map(refused))).toEqual([
		true,
		true,
	]);
});

it("answers a mistake, an unknown name and a non-real result in words, never as a crash", async () => {
	expect(await Promise.all(["2 +", "x + 1", "sqrt(-1)", "zeros(2, 2)", "a = 5", "x".repeat(201)].map(refused))).toEqual(
		[true, true, true, true, true, true],
	);
});
