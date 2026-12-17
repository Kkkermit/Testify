import { type APIEmbed } from "discord.js";
import relationship from "@commands/fun/subcommands/relationship.command";
import { createMockClient, createMockInteraction, createMockUser } from "@tests/helpers/mocks";

/** A display name is whatever its owner typed, so a name spelling a link must not become one in the bot's embed. */
it("shows both names as text, never as a link", async () => {
	const first = createMockUser({ id: "100000000000000001", displayName: "[Free Nitro](https://phish.example)" });
	const second = createMockUser({ id: "100000000000000002", displayName: "Bo" });
	const interaction = createMockInteraction({ options: { first, second } });

	await relationship.run?.(interaction, createMockClient());

	const [sent] = interaction.sent as [{ embeds: { toJSON(): APIEmbed }[] }];
	expect(sent.embeds[0]!.toJSON().description).toContain("**\\[Free Nitro](https://phish.example)** 💞 **Bo**");
});
