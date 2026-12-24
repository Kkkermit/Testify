import banned from "@events/logging/banAudit.event";
import { canReadAuditLog, writeAuditLog } from "@lib/moderation";
import { createMockClient, createMockUser } from "@tests/helpers/mocks";

jest.mock("@lib/moderation", () => ({
	memberBanned: (ban: { reason?: string }) => ({ reason: ban.reason ?? null }),
	canReadAuditLog: jest.fn(() => false),
	writeAuditLog: jest.fn(),
}));

/** With View Audit Log the reason comes with who gave it, and reading every ban of a raid back would be a request each. */
it("reads back the reason a ban was given only when the audit log cannot say it", async () => {
	const ban = { guild: { id: "1" }, user: createMockUser(), partial: true };
	const fetch = jest.fn(() => Promise.resolve({ ...ban, reason: "spam" }));

	await banned.run(createMockClient(), { ...ban, fetch } as never);
	await banned.run(createMockClient(), { ...ban, fetch: () => Promise.reject(new Error("no access")) } as never);
	expect(jest.mocked(writeAuditLog).mock.calls.map(([, , entry]) => entry?.reason)).toEqual(["spam", null]);

	jest.mocked(canReadAuditLog).mockReturnValueOnce(true);
	await banned.run(createMockClient(), { ...ban, fetch } as never);
	expect(fetch).toHaveBeenCalledTimes(1);
});
