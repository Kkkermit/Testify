import {
	type ActionRowBuilder,
	type AttachmentBuilder,
	type ButtonBuilder,
	Collection,
	DiscordAPIError,
	type Guild,
	MessageType,
	RESTJSONErrorCodes,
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
import {
	claimTicketFor,
	closeTicket,
	lockTicket,
	openTicket,
	ticketClosing,
	toggleTicketMember,
} from "@lib/tickets/ticketFlow.util";
import { readTranscriptFile } from "@lib/tickets/transcript.util";
import { imageKey } from "@testify/shared";
import { PEOPLE, SCREENSHOT, ticketConversation, ticketWorld, WORLD } from "@tests/helpers/discordWorld";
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
const BOT = "100000000000000009";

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
		viewable: true,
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
		const guild = {
			id: GUILD,
			client: { user: { id: BOT } },
			roles: { cache: new Collection([[HANDLER_ROLE, {}]]) },
			channels: { create, cache: new Collection([[CHANNEL, channel]]) },
		} as unknown as Guild;
		return { guild, create };
	}

	/** One open ticket per person, or a single member could fill the category. */
	it("refuses somebody who already has a ticket open, before making a channel", async () => {
		jest.mocked(findOpenTicket).mockResolvedValue(ticket());
		const { guild, create } = guildMaking(ticketChannel());

		await expect(openTicket(guild, setup, owner)).rejects.toThrow(strings.ticket.alreadyExists);
		expect(create).not.toHaveBeenCalled();
	});

	it("opens another when the last ticket's channel has been deleted", async () => {
		jest.mocked(findOpenTicket).mockResolvedValue(ticket({ channelId: "400000000000000099" }));
		const { guild, create } = guildMaking(ticketChannel());

		await openTicket(guild, setup, owner);

		expect(deleteTicket).toHaveBeenCalledWith("400000000000000099");
		expect(create).toHaveBeenCalledTimes(1);
	});

	it("opens another when the last one was made without letting the bot in", async () => {
		jest.mocked(findOpenTicket).mockResolvedValue(ticket());
		const { guild, create } = guildMaking({ ...ticketChannel(), viewable: false });

		await openTicket(guild, setup, owner);

		expect(create).toHaveBeenCalledTimes(1);
	});

	it("lets itself into the channel as well as the owner", async () => {
		const { guild, create } = guildMaking(ticketChannel());

		await openTicket(guild, setup, owner);

		const [options] = create.mock.calls[0] as unknown as [{ permissionOverwrites: { id: string }[] }];
		expect(options.permissionOverwrites.map(({ id }) => id)).toEqual([GUILD, BOT, OWNER, HANDLER_ROLE]);
	});

	it("says what is wrong when the staff role has been deleted", async () => {
		const { guild, create } = guildMaking(ticketChannel());
		guild.roles.cache.clear();

		await expect(openTicket(guild, setup, owner)).rejects.toThrow(strings.ticket.staffRoleGone);
		expect(create).not.toHaveBeenCalled();
	});

	it("says the server is full when Discord allows it no more channels", async () => {
		const { guild, create } = guildMaking(ticketChannel());
		const code = RESTJSONErrorCodes.MaximumNumberOfGuildChannelsReached;
		create.mockRejectedValueOnce(new DiscordAPIError({ message: "Max", code }, code, 400, "POST", "u", {}));

		await expect(openTicket(guild, setup, owner)).rejects.toThrow(strings.ticket.noRoom);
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

	/** The ticket stayed open with no buttons in it, and its owner was refused another. */
	it("leaves no ticket behind when its first message cannot be posted", async () => {
		const channel = ticketChannel();
		const { guild } = guildMaking(channel);
		jest.mocked(channel.send).mockRejectedValueOnce(new Error("Service Unavailable"));

		await expect(openTicket(guild, setup, owner)).rejects.toThrow("Service Unavailable");
		expect(channel.delete).toHaveBeenCalled();
		expect(deleteTicket).toHaveBeenCalledWith(channel.id);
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
	const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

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
	const sent = (send: jest.Mock, call = 0): Sent => (send.mock.calls[call] as [Sent])[0];
	const fileOf = (send: jest.Mock, call = 0) =>
		readTranscriptFile(((sent(send, call).files[0]?.attachment as Buffer | undefined) ?? Buffer.alloc(0)).toString());

	/** The ticket channel as discord.js builds it from what Discord sends, with Discord's file hosts answering. */
	function realTicket(): TextChannel {
		jest.spyOn(global, "fetch").mockImplementation(() => Promise.resolve(new Response(PNG, { status: 200 })));
		return ticketWorld(ticketConversation(), [PEOPLE.kate, PEOPLE.sam, PEOPLE.mo]).channel;
	}

	afterEach(() => jest.restoreAllMocks());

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

	it("posts the ticket's words and pictures in a file the dashboard can read back, then lists it", async () => {
		const send = jest.fn(() => Promise.resolve({ id: "500000000000000099" }));

		await closeTicket(clientWith(postable(send)), setup, ticket(), realTicket(), moderator);

		const file = fileOf(send);
		expect(sent(send).files[0]?.name).toBe("ticket-0007.html");
		expect(file?.transcript.messages.map((message) => message.content)).toContain(
			"My **level** reset after the update.",
		);
		expect(file?.images[imageKey(SCREENSHOT)]).toMatch(/^data:image\/png;base64,/);
		expect(sent(send).allowedMentions).toEqual({ parse: [] });
		expect(recordTranscript).toHaveBeenCalledWith(
			"65f0a1b2c3d4e5f6a7b8c9d0",
			expect.objectContaining({
				guildId: GUILD,
				ticketId: "0007",
				channelId: "400000000000000002",
				messageId: "500000000000000099",
				messageCount: 9,
				closedById: moderator.id,
				ownerName: "Sam",
				closedByName: "Kate 🌸",
			}),
		);
		expect(deleteTicket).toHaveBeenCalledWith(WORLD.ticket);
	});

	it("links the post to the transcript's dashboard page when there is a dashboard", async () => {
		const withSite = jest.fn(() => Promise.resolve({ id: "500000000000000099" }));
		const without = jest.fn(() => Promise.resolve({ id: "500000000000000099" }));

		await closeTicket(
			clientWith(postable(withSite), { DASHBOARD_ENABLED: true, DASHBOARD_BASE_URL: "https://testify.example" }),
			setup,
			ticket(),
			realTicket(),
			moderator,
		);
		await closeTicket(clientWith(postable(without)), setup, ticket(), realTicket(), moderator);

		const [link] = sent(withSite).components.flatMap((row) => row.toJSON().components);
		expect(link).toEqual(
			expect.objectContaining({
				url: `https://testify.example/guilds/${GUILD}/tickets/transcripts/65f0a1b2c3d4e5f6a7b8c9d0`,
			}),
		);
		expect(sent(without).components).toEqual([]);
	});

	/** A server whose upload limit is below the file still gets the words, with the pictures left as links. */
	it("posts the file again without its pictures when Discord refuses it as too large", async () => {
		const tooLarge = new DiscordAPIError(
			{ code: RESTJSONErrorCodes.RequestEntityTooLarge, message: "Request entity too large" },
			RESTJSONErrorCodes.RequestEntityTooLarge,
			413,
			"POST",
			"/channels/400000000000000002/messages",
			{},
		);
		const send = jest.fn().mockRejectedValueOnce(tooLarge).mockResolvedValueOnce({ id: "500000000000000098" });

		await closeTicket(clientWith(postable(send)), setup, ticket(), realTicket(), moderator);

		expect(send).toHaveBeenCalledTimes(2);
		expect(Object.keys(fileOf(send, 0)?.images ?? {}).length).toBeGreaterThan(0);
		expect(fileOf(send, 1)?.images).toEqual({});
		expect(fileOf(send, 1)?.transcript.messages).toHaveLength(9);
		expect(recordTranscript).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({ messageId: "500000000000000098" }),
		);
	});

	/** A ticket whose transcript could not be posted stays open, so it can be closed again rather than lost. */
	it("keeps the ticket open when the transcript cannot be posted", async () => {
		const send = jest.fn(() => Promise.reject(new Error("Discord is down")));

		await expect(closeTicket(clientWith(postable(send)), setup, ticket(), realTicket(), moderator)).rejects.toThrow(
			"Discord is down",
		);
		expect(send).toHaveBeenCalledTimes(1);
		expect(deleteTicket).not.toHaveBeenCalled();
	});

	/** Two presses of Close, or a press and the dashboard, both passed the open-ticket check and filed two transcripts. */
	it("files a ticket once when it is closed twice at the same time", async () => {
		let release: (value: { id: string }) => void = () => undefined;
		const send = jest.fn(() => new Promise<{ id: string }>((resolve) => (release = resolve)));
		const client = clientWith(postable(send));
		const channel = realTicket();

		const first = closeTicket(client, setup, ticket(), channel, moderator);
		await expect(closeTicket(client, setup, ticket(), channel, moderator)).rejects.toThrow(
			strings.ticket.alreadyClosing,
		);
		expect(ticketClosing(channel.id)).toBe(true);
		await waitFor(() => send.mock.calls.length === 1);
		release({ id: "500000000000000099" });
		await first;

		expect(send).toHaveBeenCalledTimes(1);
		expect(recordTranscript).toHaveBeenCalledTimes(1);
		expect(ticketClosing(channel.id)).toBe(false);
	});
});

async function waitFor(condition: () => boolean): Promise<void> {
	for (let tries = 0; tries < 200 && !condition(); tries++) await new Promise((resolve) => setImmediate(resolve));
}
