import { ChannelType, ComponentType } from "discord.js";
import ticket from "@buttons/ticket";
import { strings } from "@config/strings";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { closeTicket, openTicket, ticketClosing, toggleTicketMember } from "@lib/tickets";
import { createMockGuild, createMockMember, mockCollection, USER_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/ticketRepository", () => ({
	getTicketSetup: jest.fn(() => Promise.resolve({ handlerRoleId: "600000000000000099" })),
	getTicketByChannel: jest.fn(() => Promise.resolve({ ownerId: USER_ID })),
}));
jest.mock("@lib/tickets", () => ({
	...jest.requireActual<object>("@lib/tickets"),
	closeTicket: jest.fn(() => Promise.resolve()),
	openTicket: jest.fn(() => Promise.resolve({ toString: () => "<#500000000000000099>" })),
	requireTranscriptPostable: jest.fn(() => Promise.resolve()),
	ticketClosing: jest.fn(() => false),
	toggleTicketMember: jest.fn(() => Promise.resolve("added")),
}));
jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));

/** Anybody may press the panel, so it passes what every open control does: the pause, the blacklist and `/ticket`'s switch. */
describe("the ticket panel's open button", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	const press = () => ({
		guild: createMockGuild(),
		user: { id: USER_ID },
		locale: "en-GB",
		isButton: () => true,
		deferReply: jest.fn(() => Promise.resolve()),
		editReply: jest.fn(() => Promise.resolve()),
	});

	it("opens nothing for somebody an open control refuses", async () => {
		jest
			.mocked(checkOpenControl)
			.mockResolvedValueOnce({ failure: "You are blocked.", reason: "blacklisted", detail: null });
		const pressed = press();

		await expect(
			ticket.run(pressed as never, { client: {} as never, action: "open", args: [] }),
		).rejects.toBeInstanceOf(UserFacingError);
		expect(openTicket).not.toHaveBeenCalled();
		expect(checkOpenControl).toHaveBeenCalledWith({}, expect.objectContaining({ userId: USER_ID }), "ticket");
	});

	it("opens a ticket for anybody else", async () => {
		await ticket.run(press() as never, { client: {} as never, action: "open", args: [] });

		expect(openTicket).toHaveBeenCalledTimes(1);
	});
});

/** The member picker is staff's; a ticket's owner, or somebody whose staff role was taken, must not add people. */
it("asks for the staff role when a member is picked, not only when the picker opened", async () => {
	const owner = createMockMember({ roles: { cache: mockCollection() } } as never);
	const guild = createMockGuild({ members: { fetch: jest.fn(() => Promise.resolve(owner)) } } as never);
	const picked = {
		guild,
		user: { id: USER_ID },
		channelId: "500000000000000005",
		channel: { type: ChannelType.GuildText },
		values: ["300000000000000003"],
		isUserSelectMenu: () => true,
		update: jest.fn(),
	};

	await expect(
		ticket.run(picked as never, { client: {} as never, action: "toggle-member", args: [] }),
	).rejects.toBeInstanceOf(UserFacingError);
	expect(toggleTicketMember).not.toHaveBeenCalled();
});

describe("the ticket member picker", () => {
	const HANDLER = "200000000000000002";
	const staff = createMockMember({ roles: { cache: mockCollection([["600000000000000099", {}]]) } } as never);
	const guild = createMockGuild({ members: { fetch: jest.fn(() => Promise.resolve(staff)) } } as never);
	const inTicket = {
		guild,
		user: { id: HANDLER },
		channelId: "500000000000000005",
		channel: { type: ChannelType.GuildText },
	};
	const pick = (userId: string, bot = false, inServer = true) => ({
		...inTicket,
		values: [userId],
		users: mockCollection([[userId, { id: userId, bot }]]),
		members: mockCollection(inServer ? [[userId, {}]] : []),
		isUserSelectMenu: () => true,
		update: jest.fn(),
	});

	/** It listed the first 25 members fetched, so in a large server most people could never be added. */
	it("offers the whole server through Discord's own member search", async () => {
		const reply = jest.fn();

		await ticket.run({ ...inTicket, reply } as never, { client: {} as never, action: "members", args: [] });

		const picker = (reply.mock.calls[0] as [{ components: { components: { data: { type: number } }[] }[] }])[0];
		expect(picker.components[0]?.components[0]?.data.type).toBe(ComponentType.UserSelect);
	});

	it("adds a person, and refuses a bot, the ticket's owner or anybody outside the server", async () => {
		jest.mocked(toggleTicketMember).mockClear();
		const run = (picked: object) =>
			ticket.run(picked as never, { client: {} as never, action: "toggle-member", args: [] });

		await run(pick("300000000000000003"));
		for (const refused of [pick("300000000000000004", true), pick(USER_ID), pick("300000000000000005", false, false)]) {
			await expect(run(refused)).rejects.toBeInstanceOf(UserFacingError);
		}

		expect(toggleTicketMember).toHaveBeenCalledTimes(1);
	});
});

describe("the ticket's close button", () => {
	const owner = createMockMember();
	const press = (reply: jest.Mock) => ({
		guild: createMockGuild({ members: { fetch: jest.fn(() => Promise.resolve(owner)) } } as never),
		user: { id: USER_ID },
		channelId: "500000000000000005",
		channel: { id: "500000000000000005", type: ChannelType.GuildText },
		reply,
	});

	/** A second press used to post the closing note again and file a second transcript. */
	it("refuses a press while the ticket is already closing, before saying it is closing", async () => {
		jest.mocked(ticketClosing).mockReturnValueOnce(true);
		const reply = jest.fn(() => Promise.resolve());

		await expect(ticket.run(press(reply) as never, { client: {} as never, action: "close", args: [] })).rejects.toThrow(
			strings.ticket.alreadyClosing,
		);
		expect(reply).not.toHaveBeenCalled();
		expect(closeTicket).not.toHaveBeenCalled();
	});

	it("closes on the first press", async () => {
		const reply = jest.fn(() => Promise.resolve());

		await ticket.run(press(reply) as never, { client: {} as never, action: "close", args: [] });

		expect(reply).toHaveBeenCalledTimes(1);
		expect(closeTicket).toHaveBeenCalledTimes(1);
	});
});
