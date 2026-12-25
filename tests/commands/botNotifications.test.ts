import botNotifications from "@commands/info/botNotifications.command";
import { type TestifyClient } from "@core/client";
import { type CommandInput } from "@core/command";
import { markNoticesRead, noticeBoardFor } from "@lib/notices/noticeActions.util";
import { noticeBoard } from "@lib/notices/noticePanel.util";
import { NOTICE_COMMAND } from "@lib/notices/notices.constants";

jest.mock("@lib/notices/noticeActions.util", () => ({
	...jest.requireActual<object>("@lib/notices/noticeActions.util"),
	markNoticesRead: jest.fn(() => Promise.resolve()),
	noticeBoardFor: jest.fn(),
}));

const USER = "100000000000000002";

function ran(owner: boolean, prefix = false): { input: CommandInput; client: TestifyClient } {
	const input = {
		user: { id: USER },
		options: {},
		deferred: false,
		replied: false,
		reply: jest.fn(() => Promise.resolve()),
		...(prefix ? { replyBriefly: jest.fn() } : {}),
	} as unknown as CommandInput;
	return { input, client: { isOwner: () => owner } as unknown as TestifyClient };
}

beforeEach(() => {
	jest.mocked(noticeBoardFor).mockResolvedValue(noticeBoard([], null));
});

describe("/bot-notifications", () => {
	/** Every hint names this command, so a rename that missed the constant would send people nowhere. */
	it("is the command the hint names", () => {
		expect(botNotifications.name).toBe(NOTICE_COMMAND);
		expect(botNotifications.private).toBe(true);
	});

	/** A prefix run answers where the whole channel reads it, so "you gave this" there would be about the wrong person. */
	it("marks what it shows as read, and shows somebody their own thumbs up only on a slash run", async () => {
		const runs = [ran(true), ran(false), ran(true, true)];
		for (const { input, client } of runs) await botNotifications.run?.(input, client);

		expect(jest.mocked(noticeBoardFor).mock.calls.map(([view]) => view)).toEqual([
			{ ownerId: USER, readerId: USER },
			{ ownerId: null, readerId: USER },
			{ ownerId: USER, readerId: null },
		]);
		expect(markNoticesRead).toHaveBeenCalledWith(USER);
	});
});
