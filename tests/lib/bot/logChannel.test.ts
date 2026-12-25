import { postToLogChannel } from "@lib/bot/logChannel.util";
import { createMockClient } from "@tests/helpers/mocks";

const clientFor = (channel: unknown) =>
	createMockClient({
		logger: { warn: jest.fn() },
		channels: { fetch: jest.fn(() => Promise.resolve(channel)) },
	} as never);

describe("postToLogChannel", () => {
	/** A wrong ID or a lost permission used to lose every post without a word, so the log just looked quiet. */
	it("says once, not at every flush, that a channel cannot be posted in", async () => {
		const client = clientFor({ isSendable: () => false });

		await expect(postToLogChannel(client, "1", { content: "a" })).resolves.toBeNull();
		await postToLogChannel(client, "1", { content: "b" });

		expect(client.logger.warn).toHaveBeenCalledTimes(1);
	});

	it("pings nobody without being asked to", async () => {
		const send = jest.fn(() => Promise.resolve({ id: "9" }));

		await postToLogChannel(clientFor({ isSendable: () => true, send }), "2", { content: "@everyone" });

		expect(send).toHaveBeenCalledWith({ content: "@everyone", allowedMentions: { parse: [] } });
	});
});
