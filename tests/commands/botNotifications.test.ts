import botNotifications from "@commands/info/botNotifications.command";
import { type TestifyClient } from "@core/client";
import { type CommandInput } from "@core/command";
import { ackCounts, ackedBy, listNotices, markNoticesSeen } from "@database/repositories/noticeRepository";
import { NOTICE_ACK_ID, NOTICE_COMMAND } from "@lib/notices/notices.constants";
import { type Notice } from "@testify/shared";
import { buttonsOf, idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/noticeRepository", () => ({
	ackCounts: jest.fn(),
	ackedBy: jest.fn(),
	listNotices: jest.fn(),
	markNoticesSeen: jest.fn(() => Promise.resolve()),
}));

const USER = "100000000000000002";

const UP: Notice = {
	id: "a".repeat(24),
	title: "Music is down",
	body: "YouTube is refusing the bot.",
	tone: "problem",
	publishedAt: "2026-10-31T10:00:00.000Z",
	endsAt: null,
	updatedAt: "2026-10-31T10:00:00.000Z",
};

function ran(owner: boolean, prefix = false): { input: CommandInput; reply: jest.Mock; client: TestifyClient } {
	const reply = jest.fn((_options: unknown) => Promise.resolve());
	const input = {
		user: { id: USER },
		deferred: false,
		replied: false,
		reply,
		...(prefix ? { replyBriefly: jest.fn() } : {}),
	} as unknown as CommandInput;
	return { input, reply, client: { isOwner: () => owner } as unknown as TestifyClient };
}

const shown = (reply: jest.Mock) => reply.mock.calls[0]?.[0] as never;

beforeEach(() => {
	jest.mocked(listNotices).mockResolvedValue([UP]);
	jest.mocked(ackCounts).mockResolvedValue(new Map([[UP.id, 2]]));
	jest.mocked(ackedBy).mockResolvedValue(new Set([UP.id]));
});

describe("/bot-notifications", () => {
	/** Every hint names this command, so a rename that missed the constant would send people nowhere. */
	it("is the command the hint names", () => {
		expect(botNotifications.name).toBe(NOTICE_COMMAND);
		expect(botNotifications.private).toBe(true);
	});

	it("marks what it shows as read", async () => {
		const { input, client } = ran(false);

		await botNotifications.run?.(input, client);

		expect(markNoticesSeen).toHaveBeenCalledWith(USER);
	});

	/** One waiting to go up is the owners' to manage, so only they are shown it before it does. */
	it("shows an owner the controls and the ones still waiting to go up, and nobody else", async () => {
		const waiting: Notice = {
			...UP,
			id: "b".repeat(24),
			title: "Maintenance tonight",
			publishedAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
		};
		jest.mocked(listNotices).mockResolvedValue([waiting, UP]);
		const owner = ran(true);
		const member = ran(false);

		await botNotifications.run?.(owner.input, owner.client);
		await botNotifications.run?.(member.input, member.client);

		expect(idsOf(shown(owner.reply)).some((id) => !id.startsWith(NOTICE_ACK_ID))).toBe(true);
		expect(idsOf(shown(member.reply))).toEqual([`${NOTICE_ACK_ID}:give:${UP.id}`]);
		expect(textOf(shown(owner.reply))).toContain("Maintenance tonight");
		expect(textOf(shown(member.reply))).not.toContain("Maintenance tonight");
	});

	/** A slash run is private, but a prefix run answers where the whole channel reads it, so it must not say "you". */
	it("shows the reader their own thumbs up only where nobody else can see the board", async () => {
		const slash = ran(false);
		const prefix = ran(false, true);

		await botNotifications.run?.(slash.input, slash.client);
		await botNotifications.run?.(prefix.input, prefix.client);

		expect(buttonsOf(shown(slash.reply)).map((entry) => entry["label"])).toEqual(["You gave a thumbs up · 2"]);
		expect(buttonsOf(shown(prefix.reply)).map((entry) => entry["label"])).toEqual(["Thumbs up · 2"]);
		expect(ackedBy).toHaveBeenCalledTimes(1);
	});
});
