import banned from "@events/logging/banAudit.event";
import { writeAuditLog } from "@lib/moderation";
import { createMockClient, createMockUser } from "@tests/helpers/mocks";

jest.mock("@lib/moderation", () => ({ writeAuditLog: jest.fn() }));

it("reads back the reason a ban was given", async () => {
	const ban = { guild: { id: "1" }, user: createMockUser(), partial: true };

	await banned.run(createMockClient(), { ...ban, fetch: () => Promise.resolve({ ...ban, reason: "spam" }) } as never);
	await banned.run(createMockClient(), { ...ban, fetch: () => Promise.reject(new Error("no access")) } as never);

	const reasons = jest.mocked(writeAuditLog).mock.calls.map(([, , entry]) => entry?.fields?.[1]?.value);
	expect(reasons).toEqual(["spam", "No reason recorded"]);
});
