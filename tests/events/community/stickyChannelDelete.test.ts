import { removeSticky } from "@database/repositories/stickyRepository";
import handler from "@events/community/stickyChannelDelete.event";
import { CHANNEL_ID, createMockChannel, createMockClient, GUILD_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/stickyRepository", () => ({ removeSticky: jest.fn(() => Promise.resolve(null)) }));

/** The record outlived its channel, held one of the server's places and could not be named to `disable`. */
it("forgets the sticky message of a channel that is deleted", async () => {
	await handler.run(createMockClient(), createMockChannel());

	expect(removeSticky).toHaveBeenCalledWith(GUILD_ID, CHANNEL_ID);
});
