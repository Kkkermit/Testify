import { getActivitySettings } from "@database/repositories/botSettingsRepository";
import { openConversationOf, type StoredConversation } from "@database/repositories/modmailRepository";
import { attachDirectMessagePost, recordDirectMessage } from "@database/repositories/profileRepository";
import directMessageLog from "@events/message/directMessageLog.event";
import { ACTIVITY_DEFAULTS } from "@testify/shared";
import { createMockClient, createMockMessage } from "@tests/helpers/mocks";

jest.mock("@database/repositories/modmailRepository", () => ({
	openConversationOf: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/profileRepository", () => ({
	recordDirectMessage: jest.fn(() => Promise.resolve()),
	attachDirectMessagePost: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/botSettingsRepository", () => ({
	getActivitySettings: jest.fn(),
}));

const LOG_CHANNEL = "400000000000000009";

function directMessage() {
	return createMockMessage({ content: "hello", overrides: { guild: null, id: "500000000000000001" } });
}

function clientWith(logChannel: boolean) {
	const send = jest.fn(() => Promise.resolve({ id: "500000000000000002" }));
	const channel = { isTextBased: () => true, isSendable: () => true, send };
	const client = createMockClient(logChannel ? ({ env: { CHANNEL_DM_LOG: LOG_CHANNEL } } as never) : undefined);
	Object.assign(client.channels, { fetch: jest.fn(() => Promise.resolve(channel)) });
	return { client, send };
}

describe("direct messages to the bot", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS });
		jest.mocked(openConversationOf).mockResolvedValue(null);
	});

	/** The owner console shows them, so they are kept whether or not a DM log channel is set. */
	it("keeps a direct message for the console without a DM log channel, and posts nothing", async () => {
		const { client, send } = clientWith(false);

		await directMessageLog.run(directMessage(), client);

		expect(recordDirectMessage).toHaveBeenCalledWith(
			expect.objectContaining({ messageId: "500000000000000001", content: "hello" }),
		);
		expect(send).not.toHaveBeenCalled();
	});

	it("keeps nothing with the switch off and no DM log channel", async () => {
		jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS, directMessages: false });
		const { client } = clientWith(false);

		await directMessageLog.run(directMessage(), client);

		expect(recordDirectMessage).not.toHaveBeenCalled();
	});

	/** Mod mail goes to a server's staff, so the operator never sees it, in the console or in the channel. */
	it("keeps no message in an open mod mail conversation", async () => {
		jest.mocked(openConversationOf).mockResolvedValue({ id: "c".repeat(24) } as StoredConversation);
		const { client, send } = clientWith(true);

		await directMessageLog.run(directMessage(), client);

		expect(recordDirectMessage).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	it("posts to the DM log channel and ties the post to the kept message, for its buttons", async () => {
		const { client, send } = clientWith(true);

		await directMessageLog.run(directMessage(), client);

		expect(send).toHaveBeenCalled();
		expect(attachDirectMessagePost).toHaveBeenCalledWith("500000000000000001", "500000000000000002");
	});

	/** A channel the bot could not post in dropped every message without a word. */
	it("says so when the DM log channel cannot be posted in, and ties nothing to the message", async () => {
		const { client } = clientWith(true);
		Object.assign(client.channels, { fetch: jest.fn(() => Promise.resolve(null)) });
		const warned = jest.spyOn(client.logger, "warn");

		await directMessageLog.run(directMessage(), client);

		expect(warned).toHaveBeenCalledWith(
			expect.objectContaining({ channelId: LOG_CHANNEL }),
			expect.stringContaining("[LOG_CHANNEL]"),
		);
		expect(attachDirectMessagePost).not.toHaveBeenCalled();
	});
});
