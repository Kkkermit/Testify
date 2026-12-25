import unbanned from "@events/logging/unbanAudit.event";
import { closeLiftedSoftban, writeAuditLog } from "@lib/moderation";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@lib/moderation", () => ({
	closeLiftedSoftban: jest.fn(() => Promise.reject(new Error("database down"))),
	memberUnbanned: jest.fn(() => ({})),
	writeAuditLog: jest.fn(() => Promise.resolve()),
}));

it("logs the unban whatever becomes of the softban's record", async () => {
	const ban = { guild: { id: "1" }, user: { id: "2" } };

	await expect(unbanned.run(createMockClient(), ban as never)).rejects.toThrow("database down");

	expect(writeAuditLog).toHaveBeenCalledTimes(1);
	expect(closeLiftedSoftban).toHaveBeenCalledWith(ban.guild, "2");
});
