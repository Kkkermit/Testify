import { MessageFlags, MessageFlagsBitField } from "discord.js";
import noticeAck from "@buttons/noticeAck";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { acknowledgeNotice, noticeBoard, noticeBoardFor } from "@lib/notices";
import { OWNER_ID, USER_ID } from "@tests/helpers/mocks";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/notices", () => ({
	...jest.requireActual<object>("@lib/notices"),
	acknowledgeNotice: jest.fn(),
	noticeBoardFor: jest.fn(),
}));

const NOTICE_ID = "a".repeat(24);

function press(userId: string, flags = 0) {
	return {
		guildId: "900000000000000001",
		locale: "en-GB",
		user: { id: userId },
		message: { flags: new MessageFlagsBitField(flags) },
		isButton: () => true,
		isMessageComponent: () => true,
		isModalSubmit: () => false,
		update: jest.fn(() => Promise.resolve()),
		reply: jest.fn((_answer: unknown) => Promise.resolve()),
	};
}

function context(...args: string[]) {
	return { client: { isOwner: (id: string) => id === OWNER_ID } as never, action: "give", args: [NOTICE_ID, ...args] };
}

beforeEach(() => {
	jest.mocked(acknowledgeNotice).mockResolvedValue("claimed");
	jest.mocked(noticeBoardFor).mockResolvedValue(noticeBoard([], null));
});

describe("the thumbs up on a notification", () => {
	it("gives the presser's thumbs up and draws the board again in place", async () => {
		const interaction = press(USER_ID, MessageFlags.Ephemeral);

		await noticeAck.run(interaction as never, context());

		expect(acknowledgeNotice).toHaveBeenCalledWith(NOTICE_ID, USER_ID);
		expect(noticeBoardFor).toHaveBeenCalledWith({ ownerId: null, readerId: USER_ID });
		expect(interaction.update).toHaveBeenCalledTimes(1);
	});

	/** Anybody in the channel can see a prefix run's board, so it shows counts and never one person's own thumbs up. */
	it("draws a board the whole channel sees with nobody's own thumbs up on it", async () => {
		await noticeAck.run(press(USER_ID) as never, context());

		expect(noticeBoardFor).toHaveBeenCalledWith({ ownerId: null, readerId: null });
	});

	/** Somebody else's press on an owner's board must not take the owner's controls off it, nor hand them to the presser. */
	it("keeps an owner's controls on their board whoever presses, while they are still an owner", async () => {
		await noticeAck.run(press(USER_ID) as never, context(OWNER_ID));
		await noticeAck.run(press(USER_ID) as never, context("100000000000000009"));

		expect(jest.mocked(noticeBoardFor).mock.calls.map(([view]) => view.ownerId)).toEqual([OWNER_ID, null]);
	});

	/** Once per person on either surface: the second press changes nothing, and only the presser hears about it. */
	it("tells a second press privately that it was already given, and leaves the board alone", async () => {
		jest.mocked(acknowledgeNotice).mockResolvedValue("already");
		const interaction = press(USER_ID);

		await noticeAck.run(interaction as never, context());

		const answer = interaction.reply.mock.calls[0]?.[0] as {
			flags: number;
			embeds: { data: { description: string } }[];
		};
		expect(answer.flags).toBe(MessageFlags.Ephemeral);
		expect(answer.embeds[0]?.data.description).toMatch(/already gave this notification a thumbs up/);
		expect(interaction.update).not.toHaveBeenCalled();
	});

	/** One waiting to go up, one that has ended and one removed all refuse, so a stale board cannot count anything. */
	it("refuses a notification that is not up", async () => {
		jest.mocked(acknowledgeNotice).mockResolvedValue("gone");
		const interaction = press(USER_ID);

		await expect(noticeAck.run(interaction as never, context())).rejects.toThrow(/not up any more/);
		expect(interaction.update).not.toHaveBeenCalled();
	});

	it("refuses somebody the open controls turn away, before anything is given", async () => {
		jest.mocked(checkOpenControl).mockResolvedValueOnce("The bot is paused.");

		await expect(noticeAck.run(press(USER_ID) as never, context())).rejects.toBeInstanceOf(UserFacingError);
		expect(acknowledgeNotice).not.toHaveBeenCalled();
	});

	/** A board run in direct messages has no server, and its thumbs up still works there. */
	it("checks a press in a direct message without a server", async () => {
		await noticeAck.run({ ...press(USER_ID), guildId: null } as never, context());

		expect(checkOpenControl).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ guildId: null }),
			"bot-notifications",
		);
		expect(acknowledgeNotice).toHaveBeenCalled();
	});
});
