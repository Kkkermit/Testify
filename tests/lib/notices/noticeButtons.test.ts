import { MessageFlags, MessageFlagsBitField } from "discord.js";
import noticeAck from "@buttons/noticeAck";
import notices from "@buttons/notices";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import {
	acknowledgeNotice,
	changeNotice,
	noticeBoard,
	noticeBoardFor,
	postNotice,
	readNotice,
	removeNotice,
	whoAcknowledged,
} from "@lib/notices";
import { type Notice } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/notices", () => ({
	...jest.requireActual<object>("@lib/notices"),
	acknowledgeNotice: jest.fn(),
	changeNotice: jest.fn(),
	noticeBoardFor: jest.fn(),
	postNotice: jest.fn(),
	readNotice: jest.fn(),
	removeNotice: jest.fn(),
	whoAcknowledged: jest.fn(),
}));

const OWNER = "100000000000000001";
const READER = "200000000000000002";
const MUSIC: Notice = {
	id: "a".repeat(24),
	title: "Music is down",
	body: "YouTube is refusing the bot.",
	tone: "problem",
	publishedAt: "2026-10-31T10:00:00.000Z",
	endsAt: null,
	updatedAt: "2026-10-31T10:00:00.000Z",
};

function pressed(
	kind: "button" | "modal" | "select",
	fields: Record<string, string> = {},
	values: string[] = [],
	flags = 0,
) {
	return {
		user: { id: OWNER },
		message: { flags: new MessageFlagsBitField(flags) },
		values,
		isButton: () => kind === "button",
		isModalSubmit: () => kind === "modal",
		isStringSelectMenu: () => kind === "select",
		isMessageComponent: () => kind !== "modal",
		isFromMessage: () => true,
		fields: { getTextInputValue: (id: string) => fields[id] ?? "" },
		update: jest.fn((_panel: unknown) => Promise.resolve()),
		showModal: jest.fn(() => Promise.resolve()),
	};
}

const USERS = { fetch: jest.fn() };

function context(action: string, owner: boolean, ...args: string[]) {
	return { client: { isOwner: () => owner, users: USERS } as never, action, args: [...args, OWNER] };
}

const names = (interaction: ReturnType<typeof pressed>): string =>
	interaction.update.mock.calls.map(([panel]) => textOf(panel as never)).join("\n");

beforeEach(() => {
	jest
		.mocked(noticeBoardFor)
		.mockImplementation((view, note) =>
			Promise.resolve(noticeBoard([{ ...MUSIC, ackCount: 0, acknowledged: false }], view.ownerId, note)),
		);
	jest.mocked(whoAcknowledged).mockResolvedValue({ ackCount: 0, ackedBy: [] });
	jest.mocked(readNotice).mockResolvedValue(MUSIC);
	jest.mocked(changeNotice).mockResolvedValue(MUSIC);
	jest
		.mocked(postNotice)
		.mockImplementation((input) => Promise.resolve({ ...MUSIC, ...input, endsAt: input.endsAt ?? null }));
	jest.mocked(removeNotice).mockResolvedValue();
});

describe("the notifications panel's controls", () => {
	/** Ownership is read from the env on every press, so somebody taken off the list loses the controls at once. */
	it("refuses anybody who is not one of the bot's owners, before anything changes", async () => {
		for (const action of ["create", "save", "again", "remove-yes"]) {
			const interaction = pressed(action === "create" || action === "save" ? "modal" : "button", {
				title: "x",
				body: "y",
			});
			await expect(notices.run(interaction as never, context(action, false, MUSIC.id))).rejects.toThrow(
				UserFacingError,
			);
		}

		expect(postNotice).not.toHaveBeenCalled();
		expect(changeNotice).not.toHaveBeenCalled();
		expect(removeNotice).not.toHaveBeenCalled();
	});

	it("posts what the form says, with the kind the button chose", async () => {
		const interaction = pressed("modal", { title: "Music is down", body: "SoundCloud still plays." });

		await notices.run(interaction as never, context("create", true, "problem"));

		expect(postNotice).toHaveBeenCalledWith(
			{ title: "Music is down", body: "SoundCloud still plays.", tone: "problem", endsAt: null },
			OWNER,
			expect.any(Date),
		);
		expect(textOf(interaction.update.mock.calls[0]?.[0] as never)).toContain("Posted.");
	});

	it("tells everybody again only when asked to", async () => {
		await notices.run(pressed("button") as never, context("again", true, MUSIC.id));

		expect(changeNotice).toHaveBeenCalledWith(MUSIC.id, { notifyAgain: true });
	});

	/** A prefix run posts the owner's panel where the whole channel sees it, so who gave one is shown only in private. */
	it("shows an owner who gave the one they open a thumbs up, only where nobody else can see it", async () => {
		jest.mocked(whoAcknowledged).mockResolvedValue({ ackCount: 1, ackedBy: [{ id: READER, name: "reader" }] });
		const inPrivate = pressed("select", {}, [MUSIC.id], MessageFlags.Ephemeral);
		const inPublic = pressed("select", {}, [MUSIC.id]);

		await notices.run(inPrivate as never, context("open", true));
		await notices.run(inPublic as never, context("open", true));

		expect(names(inPrivate)).toContain("reader");
		expect(names(inPublic)).not.toMatch(/reader|Thumbs up/);
		expect(whoAcknowledged).toHaveBeenCalledTimes(1);
	});

	/** A prefix run posts the board where the whole channel sees it, so "you gave one" there would be about the owner. */
	it("shows an owner their own thumbs up only on a board nobody else can see", async () => {
		await notices.run(pressed("button", {}, [], MessageFlags.Ephemeral) as never, context("board", true));
		await notices.run(pressed("button") as never, context("board", true));

		expect(jest.mocked(noticeBoardFor).mock.calls.map(([view]) => view)).toEqual([
			{ ownerId: OWNER, readerId: OWNER },
			{ ownerId: OWNER, readerId: null },
		]);
	});

	it("asks before removing, then removes and goes back to the list", async () => {
		await notices.run(pressed("button") as never, context("remove", true, MUSIC.id));
		expect(removeNotice).not.toHaveBeenCalled();

		await notices.run(pressed("button") as never, context("remove-yes", true, MUSIC.id));
		expect(removeNotice).toHaveBeenCalledWith(MUSIC.id);
	});
});

describe("timing on the panel", () => {
	const HOUR_MS = 60 * 60 * 1000;

	it("schedules a new one and counts how long it stays up from when it goes up", async () => {
		const before = Date.now();
		const interaction = pressed("modal", { title: "Maintenance", body: "Back soon.", start: "2h", keep: "3d" });

		await notices.run(interaction as never, context("create", true, "info"));

		const input = jest.mocked(postNotice).mock.calls[0]?.[0];
		expect(Date.parse(input?.startsAt ?? "") - before).toBeGreaterThanOrEqual(2 * HOUR_MS);
		expect(Date.parse(input?.endsAt ?? "") - Date.parse(input?.startsAt ?? "")).toBe(72 * HOUR_MS);
		expect(textOf(interaction.update.mock.calls[0]?.[0] as never)).toContain("Scheduled.");
	});

	it("refuses a length of time nobody could read, by the field's name", async () => {
		const interaction = pressed("modal", { title: "x", body: "y", start: "soonish" });

		await expect(notices.run(interaction as never, context("create", true, "info"))).rejects.toThrow(/Put it up in/);
		expect(postNotice).not.toHaveBeenCalled();
	});

	/** Blank is the way back: no end means up until removed, and no start means now. */
	it("clears the end, or posts a waiting one now, when the field is left blank", async () => {
		await notices.run(pressed("modal", { time: "" }) as never, context("end-save", true, MUSIC.id));
		await notices.run(pressed("modal", { time: "" }) as never, context("start-save", true, MUSIC.id));

		expect(changeNotice).toHaveBeenNthCalledWith(1, MUSIC.id, { endsAt: null }, expect.any(Date));
		expect(changeNotice).toHaveBeenNthCalledWith(2, MUSIC.id, { notifyAgain: true }, expect.any(Date));
	});

	it("takes one already up down after the time given, counted from now", async () => {
		const before = Date.now();

		await notices.run(pressed("modal", { time: "6h" }) as never, context("end-save", true, MUSIC.id));

		const patch = jest.mocked(changeNotice).mock.calls[0]?.[1];
		expect(Date.parse(patch?.endsAt ?? "") - before).toBeGreaterThanOrEqual(6 * HOUR_MS);
		expect(Date.parse(patch?.endsAt ?? "") - before).toBeLessThan(6 * HOUR_MS + 5_000);
	});
});

describe("the thumbs up on a notification", () => {
	const ACK = { action: "give", args: [MUSIC.id] };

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

	const as = (owners: string[]) => ({ ...ACK, client: { isOwner: (id: string) => owners.includes(id) } as never });

	beforeEach(() => {
		jest.mocked(acknowledgeNotice).mockResolvedValue("claimed");
		jest.mocked(noticeBoardFor).mockResolvedValue(noticeBoard([], null));
	});

	/** A public board is redrawn as anybody sees it, so neither an owner's controls nor somebody's own thumbs up go there. */
	it("gives the presser's thumbs up and draws the board for whoever can see it", async () => {
		const cases = [
			{ who: READER, flags: MessageFlags.Ephemeral, view: { ownerId: null, readerId: READER } },
			{ who: READER, flags: 0, view: { ownerId: null, readerId: null } },
			{ who: OWNER, flags: MessageFlags.Ephemeral, view: { ownerId: OWNER, readerId: OWNER } },
			{ who: OWNER, flags: 0, view: { ownerId: null, readerId: null } },
		];
		for (const { who, flags } of cases) await noticeAck.run(press(who, flags) as never, as([OWNER]));

		expect(jest.mocked(acknowledgeNotice).mock.calls).toEqual(cases.map(({ who }) => [MUSIC.id, who]));
		expect(jest.mocked(noticeBoardFor).mock.calls.map(([view]) => view)).toEqual(cases.map(({ view }) => view));
	});

	it("tells a second press privately, refuses one that is not up, and leaves the board alone", async () => {
		jest.mocked(acknowledgeNotice).mockResolvedValueOnce("already").mockResolvedValueOnce("gone");
		const again = press(READER);
		const gone = press(READER);

		await noticeAck.run(again as never, as([]));
		await expect(noticeAck.run(gone as never, as([]))).rejects.toThrow(/not up any more/);

		const answer = again.reply.mock.calls[0]?.[0] as { flags: number; embeds: { data: { description: string } }[] };
		expect(answer.flags).toBe(MessageFlags.Ephemeral);
		expect(answer.embeds[0]?.data.description).toMatch(/already gave this notification a thumbs up/);
		expect([again.update, gone.update].every((update) => update.mock.calls.length === 0)).toBe(true);
	});

	it("asks the open controls first, in a server and in a direct message", async () => {
		jest
			.mocked(checkOpenControl)
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ failure: "The bot is paused.", reason: "paused", detail: null });

		await noticeAck.run({ ...press(READER), guildId: null } as never, as([]));
		await expect(noticeAck.run(press(READER) as never, as([]))).rejects.toBeInstanceOf(UserFacingError);

		expect(jest.mocked(checkOpenControl).mock.calls.map(([, who]) => who.guildId)).toEqual([
			null,
			"900000000000000001",
		]);
		expect(acknowledgeNotice).toHaveBeenCalledTimes(1);
	});
});
