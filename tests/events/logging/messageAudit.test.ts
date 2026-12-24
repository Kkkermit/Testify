import deleted from "@events/logging/messageAudit.event";
import edited from "@events/logging/messageUpdateAudit.event";
import { writeAuditLog } from "@lib/moderation";
import { createMockClient, createMockMessage, createMockUser } from "@tests/helpers/mocks";

jest.mock("@lib/moderation", () => ({
	messageDeleted: () => "deleted",
	messageEdited: () => "edited",
	writeAuditLog: jest.fn(() => Promise.resolve()),
}));

/** The bot's own panels are edited on every press, and a log of a log would never end. */
it("logs what people wrote, and nothing of a bot's or of a direct message", async () => {
	const client = createMockClient();
	const bots = createMockMessage({ overrides: { author: createMockUser({ bot: true }) } });
	const direct = createMockMessage({ inGuild: false });
	const persons = createMockMessage();

	for (const message of [bots, direct, persons]) {
		await deleted.run(client, message as never);
		await edited.run(client, message as never, message as never);
	}

	expect(jest.mocked(writeAuditLog).mock.calls.map(([, , entry]) => entry)).toEqual(["deleted", "edited"]);
});
