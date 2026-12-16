import { ChannelType, ComponentType } from "discord.js";
import ticket from "@buttons/ticket";
import { UserFacingError } from "@core/errors";
import { toggleTicketMember } from "@lib/tickets";
import { createMockGuild, createMockMember, mockCollection, USER_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/ticketRepository", () => ({
	getTicketSetup: jest.fn(() => Promise.resolve({ handlerRoleId: "600000000000000099" })),
	getTicketByChannel: jest.fn(() => Promise.resolve({ ownerId: USER_ID })),
}));
jest.mock("@lib/tickets", () => ({
	...jest.requireActual<object>("@lib/tickets"),
	toggleTicketMember: jest.fn(() => Promise.resolve("added")),
}));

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
