import guildList from "@buttons/guildList";
import { UserFacingError } from "@core/errors";
import { createMockClient, mockCollection, OWNER_ID, USER_ID } from "@tests/helpers/mocks";

/** Every server the bot is in is the owners' to read, so paging the list asks who is pressing, as `/guild-list` does. */

function client() {
	const guild = { id: "900000000000000001", name: "Secret HQ", memberCount: 3, joinedTimestamp: 0 };
	return createMockClient({ guilds: { cache: mockCollection([[guild.id, guild]]) } } as never);
}

function press(userId: string) {
	return {
		guildId: null,
		user: { id: userId },
		isMessageComponent: () => true,
		update: jest.fn(() => Promise.resolve()),
	};
}

it("shows nothing to somebody who is not an owner of the bot", async () => {
	const interaction = press(USER_ID);

	await expect(
		guildList.run(interaction as never, { client: client(), action: "goto", args: ["-", "1", USER_ID] }),
	).rejects.toBeInstanceOf(UserFacingError);
	expect(interaction.update).not.toHaveBeenCalled();
});

it("pages the list for an owner", async () => {
	const interaction = press(OWNER_ID);

	await guildList.run(interaction as never, { client: client(), action: "goto", args: ["-", "0", OWNER_ID] });

	expect(interaction.update).toHaveBeenCalledTimes(1);
});
