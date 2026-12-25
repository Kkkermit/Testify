import { purgeGuild } from "@database/repositories/guildRepository";
import guildDelete from "@events/create/guildDelete.event";
import { announceGuildChange } from "@lib/bot";
import { createMockClient, createMockGuild } from "@tests/helpers/mocks";

jest.mock("@database/repositories/guildRepository", () => ({ purgeGuild: jest.fn() }));
jest.mock("@lib/bot", () => ({ announceGuildChange: jest.fn(() => Promise.resolve()) }));

/** The post came after the data was deleted, so a database that was away meant nobody heard the bot had been removed. */
it("says the bot left a server whose data could not be deleted", async () => {
	jest.mocked(purgeGuild).mockRejectedValue(new Error("no primary"));

	await expect(guildDelete.run(createMockClient(), createMockGuild())).rejects.toThrow("no primary");
	expect(announceGuildChange).toHaveBeenCalled();
});
