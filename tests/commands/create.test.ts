import create from "@commands/moderation/create.command";
import { UserFacingError } from "@core/errors";
import { createMockChannel, createMockClient, createMockGuild, createMockInteraction } from "@tests/helpers/mocks";

function postIn(options: Record<string, string>) {
	const channel = createMockChannel({
		guild: createMockGuild(),
		permissionsFor: jest.fn(() => ({ missing: () => [] })),
	} as never);
	const interaction = createMockInteraction({ subcommand: "embed", options, overrides: { channel } });
	const run = create.subcommands?.find((sub) => sub.name === "embed")?.run?.(interaction, createMockClient());
	return { channel, run };
}

/** Each option has its own cap, and together they reach past the 6,000 characters Discord takes for one embed. */
describe("/create embed", () => {
	it("refuses an embed longer than Discord takes, rather than failing to post it", async () => {
		const longest = {
			title: "t".repeat(256),
			description: "d".repeat(4_096),
			footer: "f".repeat(256),
			...Object.fromEntries(
				[1, 2, 3].flatMap((at) => [
					[`field-${at}-name`, "n".repeat(256)],
					[`field-${at}-value`, "v".repeat(1_024)],
				]),
			),
		};
		const { channel, run } = postIn(longest);

		await expect(run).rejects.toBeInstanceOf(UserFacingError);
		expect(channel.send).not.toHaveBeenCalled();
	});

	it("posts one that fits", async () => {
		const { channel, run } = postIn({ title: "Rules", description: "Be kind." });

		await run;
		expect(channel.send).toHaveBeenCalled();
	});
});
