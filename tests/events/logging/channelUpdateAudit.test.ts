import { getVoiceCounter } from "@database/repositories/voiceCounterRepository";
import updated from "@events/logging/channelUpdateAudit.event";
import { writeAuditLog } from "@lib/moderation";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/voiceCounterRepository", () => ({ getVoiceCounter: jest.fn() }));
jest.mock("@lib/moderation", () => ({
	channelChange: (before: { name: string }, after: { name: string }) => `${before.name} → ${after.name}`,
	writeAuditLog: jest.fn(() => Promise.resolve()),
}));

const channel = (name: string) => ({ id: "1", name, guild: { id: "2" }, isDMBased: () => false });

/** discord.js hands every listener the one live channel, so a second rename would otherwise be told in the first one's post. */
it("says what a rename was even when the channel is renamed again before it is posted", async () => {
	const after = channel("rules");
	jest.mocked(getVoiceCounter).mockImplementationOnce(() => {
		after.name = "faq";
		return Promise.resolve(null);
	});

	await updated.run(createMockClient(), channel("general") as never, after as never);

	expect(writeAuditLog).toHaveBeenCalledWith(expect.anything(), after.guild, "general → rules");
});
