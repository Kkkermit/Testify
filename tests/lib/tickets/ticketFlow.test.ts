import {
	type ActionRowBuilder,
	type AttachmentBuilder,
	type ButtonBuilder,
	Collection,
	type Guild,
	MessageType,
	type TextChannel,
	type User,
} from "discord.js";
import { strings } from "@config/strings";
import { type TicketRecord, type TicketSetupRecord } from "@database/models/tickets.schema";
import {
	addTicketMember,
	claimTicket,
	createTicket,
	deleteTicket,
	findOpenTicket,
	recordTranscript,
	removeTicketMember,
	setTicketLocked,
} from "@database/repositories/ticketRepository";
import { claimTicketFor, closeTicket, lockTicket, openTicket, toggleTicketMember } from "@lib/tickets/ticketFlow.util";
import { readTranscriptFile } from "@lib/tickets/transcript.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/ticketRepository", () => ({
	addTicketMember: jest.fn(() => Promise.resolve()),
	claimTicket: jest.fn(() => Promise.resolve(true)),
	createTicket: jest.fn(() => Promise.resolve({})),
	deleteTicket: jest.fn(() => Promise.resolve()),
	findOpenTicket: jest.fn(() => Promise.resolve(null)),
	newTranscriptId: jest.fn(() => "65f0a1b2c3d4e5f6a7b8c9d0"),
	recordTranscript: jest.fn(() => Promise.resolve()),
	removeTicketMember: jest.fn(() => Promise.resolve()),
	setTicketLocked: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const HANDLER_ROLE = "300000000000000003";
const CHANNEL = "400000000000000009";

const setup: TicketSetupRecord = {
	guildId: GUILD,
	channelId: "400000000000000001",
	categoryId: "400000000000000005",
	transcriptChannelId: "400000000000000002",
	handlerRoleId: HANDLER_ROLE,
	everyoneRoleId: GUILD,
	description: "Press the button",
	buttonLabel: "Create ticket",
	buttonEmoji: "🎫",
	messageId: null,
	createdAt: new Date(),
	updatedAt: new Date(),
};

function ticket(overrides: Partial<TicketRecord> = {}): TicketRecord {
	return {
		guildId: GUILD,
		ownerId: OWNER,
		memberIds: [],
		ticketId: "0007",
		channelId: CHANNEL,
		isLocked: false,
		isClaimed: false,
		claimedById: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		...overrides,
	};
}

const owner = {
	id: OWNER,
	username: "sam",
	displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/0.png",
	toString: () => `<@${OWNER}>`,
} as unknown as User;
const moderator = {
	id: "100000000000000002",
	username: "kit",
	displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/1.png",
	toString: () => "<@100000000000000002>",
} as unknown as User;

function ticketChannel() {
	const said = {
		id: "500000000000000001",
		type: MessageType.Default,
		author: owner,
		member: null,
		content: "my level reset",
		flags: { has: () => false },
		components: [],
		attachments: new Collection(),
		embeds: [],
		stickers: new Collection(),
		reference: null,
		channelId: CHANNEL,
		createdAt: new Date("2026-10-25T10:01:00.000Z"),
		editedAt: null,
		mentions: { users: new Collection(), roles: new Collection(), channels: new Collection() },
	};
	return {
		id: CHANNEL,
		name: "ticket-0007",
		guild: { id: GUILD, name: "Pixel Harbour", members: { cache: new Collection() } },
		client: { users: { fetch: jest.fn(() => Promise.resolve(moderator)) } },
		messages: {
			fetch: jest.fn(({ before }: { before?: string }) =>
				Promise.resolve(new Collection(before === undefined ? [[said.id, said]] : [])),
			),
		},
		send: jest.fn(() => Promise.resolve({})),
		delete: jest.fn(() => Promise.resolve()),
		permissionOverwrites: { edit: jest.fn(() => Promise.resolve()), delete: jest.fn(() => Promise.resolve()) },
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(findOpenTicket).mockResolvedValue(null);
	jest.mocked(claimTicket).mockResolvedValue(true as never);
});

describe("openTicket", () => {
	function guildMaking(channel: ReturnType<typeof ticketChannel>) {
		const create = jest.fn(() => Promise.resolve(channel));
		return { guild: { id: GUILD, channels: { create } } as unknown as Guild, create };
	}

	/** One open ticket per person, or a single member could fill the category. */
	it("refuses somebody who already has a ticket open, before making a channel", async () => {
		jest.mocked(findOpenTicket).mockResolvedValue(ticket());
		const { guild, create } = guildMaking(ticketChannel());

		await expect(openTicket(guild, setup, owner)).rejects.toThrow(strings.ticket.alreadyExists);
		expect(create).not.toHaveBeenCalled();
	});

	/** Pings are off unless a message names them, so the staff role has to be named or a new ticket reaches nobody. */
	it("pings the person who opened it and the staff role, and nobody else", async () => {
		const channel = ticketChannel();
		const { guild } = guildMaking(channel);

		await openTicket(guild, setup, owner);

		expect(channel.send).toHaveBeenCalledWith(
			expect.objectContaining({ allowedMentions: { users: [OWNER], roles: [HANDLER_ROLE] } }),
		);
	});

	/** Two presses of Create ticket both passed the check before either was recorded, so one person got two channels. */
	it("makes one channel for a double press", async () => {
		const { guild, create } = guildMaking(ticketChannel());

		const results = await Promise.allSettled([openTicket(guild, setup, owner), openTicket(guild, setup, owner)]);

		expect(create).toHaveBeenCalledTimes(1);
		expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
	});

	/** A channel with no record behind it is one no button can close. */
	it("takes the channel down again when the ticket cannot be recorded", async () => {
		const channel = ticketChannel();
		const { guild } = guildMaking(channel);
		jest.mocked(createTicket).mockRejectedValueOnce(new Error("database is down"));

		await expect(openTicket(guild, setup, owner)).rejects.toThrow("database is down");
		expect(channel.delete).toHaveBeenCalled();
		expect(channel.send).not.toHaveBeenCalled();
	});

	it("keeps a long username inside Discord's 100-character channel name", async () => {
		const { guild, create } = guildMaking(ticketChannel());

		await openTicket(guild, setup, { ...owner, username: "x".repeat(150), toString: owner.toString } as User);

		expect((create.mock.calls[0] as unknown as [{ name: string }])[0].name).toHaveLength(100);
	});
});

describe("lockTicket", () => {
	it("refuses to lock what is already locked, or unlock what is open", async () => {
		const channel = ticketChannel() as unknown as TextChannel;

		await expect(lockTicket(channel, ticket({ isLocked: true }), true)).rejects.toThrow(strings.ticket.alreadyLocked);
		await expect(lockTicket(channel, ticket(), false)).rejects.toThrow(strings.ticket.alreadyUnlocked);
		expect(setTicketLocked).not.toHaveBeenCalled();
	});
});

describe("claimTicketFor", () => {
	/** The claim is conditional in the database, so two handlers pressing at once cannot both hold it. */
	it("names whoever already holds it when the claim loses, and never writes a mention of nobody", async () => {
		jest.mocked(claimTicket).mockResolvedValue(false as never);

		await expect(claimTicketFor(ticket({ claimedById: "100000000000000003" }), moderator.id)).rejects.toThrow(
			"<@100000000000000003>",
		);
		await expect(claimTicketFor(ticket(), moderator.id)).rejects.toThrow("Somebody else has just claimed");
	});
});

describe("toggleTicketMember", () => {
	const GUEST = "100000000000000005";

	it("shows somebody already on it out again", async () => {
		const channel = ticketChannel();

		await expect(
			toggleTicketMember(channel as unknown as TextChannel, ticket({ memberIds: [GUEST] }), GUEST),
		).resolves.toBe("removed");
		expect(channel.permissionOverwrites.delete).toHaveBeenCalledWith(GUEST);
		expect(removeTicketMember).toHaveBeenCalledWith(CHANNEL, GUEST);
		expect(addTicketMember).not.toHaveBeenCalled();
	});
});

describe("closeTicket", () => {
	function clientWith(destination: unknown, env: Record<string, unknown> = {}) {
		return createMockClient({
			channels: { fetch: jest.fn(() => Promise.resolve(destination)) },
			env: { DISCORD_OWNER_IDS: [], DISABLED_FEATURES: [], ...env },
		} as never);
	}

	const postable = (send: jest.Mock) => ({
		id: "400000000000000002",
		isTextBased: () => true,
		isSendable: () => true,
		isDMBased: () => false,
		send,
	});

	interface Sent {
		files: AttachmentBuilder[];
		components: ActionRowBuilder<ButtonBuilder>[];
		allowedMentions: unknown;
	}
	const sent = (send: jest.Mock): Sent => (send.mock.calls[0] as [Sent])[0];

	/** A transcript channel that has gone must not stop the ticket closing. */
	it("still closes when the transcript channel cannot be posted in", async () => {
		const channel = ticketChannel();

		await closeTicket(
			clientWith({ isTextBased: () => true, isSendable: () => false, isDMBased: () => false }),
			setup,
			ticket(),
			channel as unknown as TextChannel,
			moderator,
		);

		expect(channel.messages.fetch).not.toHaveBeenCalled();
		expect(recordTranscript).not.toHaveBeenCalled();
		expect(deleteTicket).toHaveBeenCalledWith(CHANNEL);
	});

	it("posts the ticket's words in a file the dashboard can read back, then lists it", async () => {
		const send = jest.fn(() => Promise.resolve({ id: "500000000000000099" }));

		await closeTicket(
			clientWith(postable(send)),
			setup,
			ticket(),
			ticketChannel() as unknown as TextChannel,
			moderator,
		);

		const [file] = sent(send).files;
		expect(file?.name).toBe("ticket-0007.html");
		const data = readTranscriptFile((file?.attachment as Buffer).toString());
		expect(data?.messages.map((message) => message.content)).toEqual(["my level reset"]);
		expect(data?.guildId).toBe(GUILD);
		expect(sent(send).allowedMentions).toEqual({ parse: [] });
		expect(recordTranscript).toHaveBeenCalledWith(
			"65f0a1b2c3d4e5f6a7b8c9d0",
			expect.objectContaining({
				guildId: GUILD,
				ticketId: "0007",
				channelId: "400000000000000002",
				messageId: "500000000000000099",
				messageCount: 1,
				closedById: moderator.id,
			}),
		);
		expect(deleteTicket).toHaveBeenCalledWith(CHANNEL);
	});

	it("links the post to the transcript's dashboard page when there is a dashboard", async () => {
		const withSite = jest.fn(() => Promise.resolve({ id: "500000000000000099" }));
		const without = jest.fn(() => Promise.resolve({ id: "500000000000000099" }));

		await closeTicket(
			clientWith(postable(withSite), { DASHBOARD_ENABLED: true, DASHBOARD_BASE_URL: "https://testify.example" }),
			setup,
			ticket(),
			ticketChannel() as unknown as TextChannel,
			moderator,
		);
		await closeTicket(
			clientWith(postable(without)),
			setup,
			ticket(),
			ticketChannel() as unknown as TextChannel,
			moderator,
		);

		const [link] = sent(withSite).components.flatMap((row) => row.toJSON().components);
		expect(link).toEqual(
			expect.objectContaining({
				url: `https://testify.example/guilds/${GUILD}/tickets/transcripts/65f0a1b2c3d4e5f6a7b8c9d0`,
			}),
		);
		expect(sent(without).components).toEqual([]);
	});
});
