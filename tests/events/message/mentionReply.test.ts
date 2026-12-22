import { PermissionsBitField } from "discord.js";
import handler from "@events/message/mentionReply.event";
import { BOT_ID, createMockChannel, createMockClient, createMockMessage } from "@tests/helpers/mocks";

jest.mock("@database/repositories/prefixRepository", () => ({ getPrefix: jest.fn(() => Promise.resolve("t?")) }));

const mention = (channel = createMockChannel()) =>
	createMockMessage({ content: `<@${BOT_ID}>`, overrides: { channel } });

describe("mentioning the bot on its own", () => {
	it("answers with the prefix and stops the chain", async () => {
		const message = mention();

		await expect(handler.run(message, createMockClient())).resolves.toBe(true);
		expect(JSON.stringify(message.sent)).toContain("t?help");
	});

	/** The refused reply threw, which logged it as a bug and let the later handlers run on the mention. */
	it("says nothing where it may not post, and still stops the chain", async () => {
		const message = mention(createMockChannel({ permissionsFor: () => new PermissionsBitField() }));

		await expect(handler.run(message, createMockClient())).resolves.toBe(true);
		expect(message.reply).not.toHaveBeenCalled();
	});
});
