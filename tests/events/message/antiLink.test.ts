import { Collection } from "discord.js";
import { getAntiLink } from "@database/repositories/antiLinkRepository";
import editHandler from "@events/community/antiLinkEdit.event";
import handler from "@events/message/antiLink.event";
import prefixCommands from "@events/message/prefixCommands.event";
import { issueWarning } from "@lib/moderation/warnActions.util";
import { createMockClient, createMockMessage } from "@tests/helpers/mocks";

jest.mock("@database/repositories/antiLinkRepository", () => ({ getAntiLink: jest.fn() }));
jest.mock("@lib/moderation/warnActions.util", () => ({
	...jest.requireActual<object>("@lib/moderation/warnActions.util"),
	issueWarning: jest.fn(() => Promise.resolve({ outcome: { count: 1 } })),
}));

function linked(deletes: boolean) {
	return createMockMessage({
		content: "see https://example.com",
		overrides: {
			member: { permissions: { has: () => false } },
			delete: jest.fn(() => (deletes ? Promise.resolve() : Promise.reject(new Error("Missing Permissions")))),
			channel: { isSendable: () => false },
		} as never,
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getAntiLink).mockResolvedValue({ bypassPermission: "ManageMessages" } as never);
});

describe("the link filter", () => {
	/** A link the bot could not delete is still warned for, but only one it took down counts as a deletion. */
	it("counts a link it deleted, and not one Discord would not let it delete", async () => {
		const track = jest.fn();
		const client = createMockClient({ shardlens: { track } } as never);

		await handler.run(linked(true), client);
		await handler.run(linked(false), client);

		expect(track.mock.calls).toEqual([["link_deleted", {}, { guildId: expect.any(String) as string }]]);
		expect(issueWarning).toHaveBeenCalledTimes(2);
	});

	it("reads the message inside a forward", async () => {
		const messageSnapshots = new Collection([["1", { content: "see https://example.com" }]]);
		const forward = Object.assign(linked(true), { content: "", messageSnapshots }) as never;

		expect(await handler.run(forward, createMockClient())).toBe(true);
		expect(issueWarning).toHaveBeenCalledTimes(1);
	});

	/** The prefix commands stop the chain, so `t?ping https://…` kept its link while the filter never saw it. */
	it("reads a message before the prefix commands can stop the chain", () => {
		expect(handler.order ?? 100).toBeLessThan(prefixCommands.order ?? 100);
	});

	it("reads a message its author has just edited, and not one Discord only redrew", async () => {
		const edited = (editedTimestamp: number | null) => Object.assign(linked(true), { editedTimestamp }) as never;
		const now = Date.now();

		await editHandler.run(createMockClient(), edited(null), edited(null));
		await editHandler.run(createMockClient(), edited(null), edited(now - 3_600_000));
		await editHandler.run(createMockClient(), edited(now), edited(now));
		expect(issueWarning).not.toHaveBeenCalled();

		await editHandler.run(createMockClient(), edited(null), edited(now));
		expect(issueWarning).toHaveBeenCalledTimes(1);
	});
});
