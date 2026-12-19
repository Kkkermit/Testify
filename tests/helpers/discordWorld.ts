import {
	type APIGuild,
	type APIGuildMember,
	type APIMessage,
	type APIRole,
	type APIUser,
	ButtonStyle,
	ChannelType,
	type RoleFlags,
	Client,
	ClientUser,
	ComponentType,
	GatewayIntentBits,
	type Guild,
	MessageFlags,
	MessageType,
	SnowflakeUtil,
	type TextChannel,
} from "discord.js";

/**
 * A server, a ticket channel and its messages built by discord.js itself from the payloads Discord sends, with only
 * the network replaced, so code under test meets the objects a live bot meets.
 */

export const WORLD = {
	guild: "900000000000000001",
	ticket: "400000000000000020",
	transcripts: "400000000000000002",
	rules: "400000000000000001",
	bot: "200000000000000001",
	owner: "100000000000000002",
	staff: "100000000000000001",
	left: "100000000000000009",
	support: "300000000000000003",
	vip: "300000000000000004",
} as const;

export function apiUser(id: string, username: string, extra: Partial<APIUser> = {}): APIUser {
	return { id, username, global_name: null, avatar: null, discriminator: "0", ...extra };
}

export function apiRole(id: string, name: string, color: number, position: number): APIRole {
	return {
		id,
		name,
		color,
		colors: { primary_color: color, secondary_color: null, tertiary_color: null },
		hoist: color !== 0,
		icon: null,
		unicode_emoji: null,
		position,
		permissions: "0",
		managed: false,
		mentionable: true,
		flags: 0 as RoleFlags,
	};
}

export function apiMember(roles: string[], extra: Partial<APIGuildMember> = {}): Omit<APIGuildMember, "user"> {
	return {
		roles,
		nick: null,
		avatar: null,
		joined_at: "2026-01-01T00:00:00.000Z",
		deaf: false,
		mute: false,
		flags: 0,
		...extra,
	} as Omit<APIGuildMember, "user">;
}

let sequence = 0;

/** A message in the ticket channel a minute after the last, with the id Discord would give it at that time. */
export function apiMessage(author: APIUser, extra: Partial<APIMessage> & { member?: object } = {}): APIMessage {
	sequence += 1;
	const at = new Date(Date.UTC(2026, 9, 25, 10, 0) + sequence * 60_000);
	return {
		id: SnowflakeUtil.generate({ timestamp: at, increment: BigInt(sequence) }).toString(),
		channel_id: WORLD.ticket,
		guild_id: WORLD.guild,
		author,
		content: "",
		timestamp: at.toISOString(),
		edited_timestamp: null,
		tts: false,
		mention_everyone: false,
		mentions: [],
		mention_roles: [],
		attachments: [],
		embeds: [],
		pinned: false,
		type: MessageType.Default,
		flags: 0,
		components: [],
		...extra,
	} as APIMessage;
}

export interface TicketWorld {
	client: Client<true>;
	guild: Guild;
	channel: TextChannel;
	/** Every REST call the code made, by method and route. */
	calls: string[];
}

/** Builds the server and answers the REST calls a capture makes from the messages given, newest first. */
export function ticketWorld(messages: APIMessage[], users: APIUser[] = []): TicketWorld {
	const client: Client = new Client({
		intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
	});
	(client as { user: ClientUser }).user = new (
		ClientUser as unknown as new (client: Client, data: APIUser) => ClientUser
	)(client, apiUser(WORLD.bot, "Testify", { bot: true }));

	const guildData = {
		id: WORLD.guild,
		name: "Pixel Harbour",
		icon: "a1b2c3",
		owner_id: WORLD.staff,
		roles: [
			apiRole(WORLD.guild, "@everyone", 0, 0),
			apiRole(WORLD.support, "Support", 0x3498db, 2),
			apiRole(WORLD.vip, "VIP", 0xe91e63, 1),
		],
		emojis: [],
		stickers: [],
		features: [],
	} as unknown as APIGuild;
	const guild = (client.guilds as unknown as { _add: (data: APIGuild) => Guild })._add(guildData);

	const add = client.channels as unknown as { _add: (data: object, guild: Guild) => unknown };
	const channel = add._add(
		{ id: WORLD.ticket, type: ChannelType.GuildText, guild_id: WORLD.guild, name: "ticket-kate", position: 3 },
		guild,
	) as TextChannel;
	add._add({ id: WORLD.rules, type: ChannelType.GuildText, guild_id: WORLD.guild, name: "rules", position: 1 }, guild);

	const newestFirst = [...messages].sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));
	const calls: string[] = [];
	const rest = client.rest as unknown as {
		get: (route: string, options?: { query?: URLSearchParams }) => Promise<unknown>;
	};
	rest.get = (route, options) => {
		calls.push(`GET ${route}`);
		if (route === `/channels/${WORLD.ticket}/messages`) {
			const limit = Number(options?.query?.get("limit") ?? 50);
			const before = options?.query?.get("before");
			const start = before === null || before === undefined ? 0 : newestFirst.findIndex((m) => m.id === before) + 1;
			return Promise.resolve(newestFirst.slice(start, start + limit));
		}
		const user = users.find((each) => route === `/users/${each.id}`);
		if (user !== undefined) return Promise.resolve(user);
		return Promise.reject(Object.assign(new Error("Unknown"), { status: 404 }));
	};

	return { client: client as Client<true>, guild, channel, calls };
}

export const PEOPLE = {
	bot: apiUser(WORLD.bot, "Testify", { bot: true, avatar: "b0b" }),
	kate: apiUser(WORLD.owner, "kate", { global_name: "Kate", avatar: "a11ce" }),
	sam: apiUser(WORLD.staff, "sam", { global_name: "Sam" }),
	drifter: apiUser(WORLD.left, "drifter"),
	mo: apiUser("100000000000000003", "mo", { global_name: "Mo" }),
};

const KATE_MEMBER = apiMember([WORLD.vip], { nick: "Kate 🌸", avatar: "9a9a" });
const SAM_MEMBER = apiMember([WORLD.support]);

export const SCREENSHOT =
	"https://cdn.discordapp.com/attachments/400000000000000020/600000000000000001/rank.png?ex=6720&is=671f&hm=abc";

/**
 * A ticket as Discord sends it: the bot's welcome with buttons, a screenshot, a reply, a slash command's card, a pin,
 * a reaction and a sticker, a Components V2 panel, an automod notice and an @everyone from somebody who has left.
 */
export function ticketConversation(): APIMessage[] {
	const { bot, kate, sam, drifter } = PEOPLE;
	const older = apiMessage(kate, { content: "From last week: my level was 12 😀😀", member: KATE_MEMBER });
	const welcome = apiMessage(bot, {
		content: `<@${WORLD.owner}> <@&${WORLD.support}>`,
		mentions: [{ ...kate, member: KATE_MEMBER }] as never,
		mention_roles: [WORLD.support],
		embeds: [
			{
				title: "Thanks for opening a ticket",
				description: `Somebody from **Support** will be with you soon. <@${PEOPLE.mo.id}> is on call.`,
				color: 0x8a2a6b,
				footer: { text: "Testify" },
			},
		],
		components: [
			{
				type: ComponentType.ActionRow,
				components: [
					{
						type: ComponentType.Button,
						style: ButtonStyle.Danger,
						label: "Close",
						custom_id: "ticket:close",
						emoji: { name: "🔒" },
					},
					{ type: ComponentType.Button, style: ButtonStyle.Success, label: "Claim", custom_id: "ticket:claim" },
				],
			},
		] as never,
	});
	const asked = apiMessage(kate, {
		content: "My **level** reset after the update.",
		member: KATE_MEMBER,
		attachments: [
			{
				id: "600000000000000001",
				filename: "rank.png",
				size: 48_213,
				url: SCREENSHOT,
				proxy_url: SCREENSHOT.replace("cdn.discordapp.com", "media.discordapp.net"),
				content_type: "image/png",
				width: 2_048,
				height: 512,
				description: "My rank card",
			},
		] as never,
	});
	const reply = apiMessage(sam, {
		type: MessageType.Reply,
		content: "Found it — run `/rank` again.",
		member: SAM_MEMBER,
		message_reference: { type: 0, message_id: asked.id, channel_id: WORLD.ticket, guild_id: WORLD.guild },
		referenced_message: asked,
		mentions: [{ ...kate, member: KATE_MEMBER }] as never,
	});
	const lateReply = apiMessage(sam, {
		type: MessageType.Reply,
		content: "That matches last week.",
		member: SAM_MEMBER,
		message_reference: { type: 0, message_id: older.id, channel_id: WORLD.ticket, guild_id: WORLD.guild },
		referenced_message: older,
	});
	const command = apiMessage(bot, {
		type: MessageType.ChatInputCommand,
		interaction: { id: "700000000000000001", type: 2, name: "rank", user: kate },
		interaction_metadata: {
			id: "700000000000000001",
			type: 2,
			user: kate,
			authorizing_integration_owners: {},
		} as never,
		embeds: [
			{
				author: {
					name: "Kate",
					icon_url: "https://cdn.discordapp.com/avatars/1/a.webp",
					proxy_icon_url: "https://images-ext-1.discordapp.net/external/x/a.webp",
				},
				title: "Level 12",
				color: 0x3498db,
				fields: [
					{ name: "XP", value: "1,234", inline: true },
					{ name: "Rank", value: "#4", inline: true },
				],
				thumbnail: {
					url: "https://example.com/thumb.png",
					proxy_url: "https://images-ext-1.discordapp.net/external/y/thumb.png",
				},
				image: {
					url: "attachment://card.png",
					proxy_url: SCREENSHOT.replace("rank", "card").replace("cdn.discordapp.com", "media.discordapp.net"),
					width: 934,
					height: 282,
				},
				footer: { text: "Levels", icon_url: "https://cdn.discordapp.com/emojis/800000000000000002.png" },
				timestamp: "2026-10-25T10:05:00.000Z",
			},
		],
	});
	const pin = apiMessage(sam, {
		type: MessageType.ChannelPinnedMessage,
		member: SAM_MEMBER,
		message_reference: { type: 0, message_id: asked.id, channel_id: WORLD.ticket, guild_id: WORLD.guild },
	});
	const thanks = apiMessage(kate, {
		content: "Thank you! ||you are the best|| <:pog:800000000000000001>",
		member: KATE_MEMBER,
		reactions: [
			{
				emoji: { id: null, name: "👍" },
				count: 2,
				count_details: { burst: 0, normal: 2 },
				me: false,
				me_burst: false,
				burst_colors: [],
			},
		] as never,
		sticker_items: [{ id: "800000000000000009", name: "Wave", format_type: 1 }],
	});
	const panel = apiMessage(bot, {
		flags: MessageFlags.IsComponentsV2,
		components: [
			{
				type: ComponentType.Container,
				accent_color: 0x2ecc71,
				components: [
					{
						type: ComponentType.TextDisplay,
						content: `## Resolved\n<@${WORLD.owner}>, ask <@&${WORLD.vip}> for perks.`,
					},
					{ type: ComponentType.Separator, divider: true, spacing: 2 },
					{
						type: ComponentType.Section,
						components: [{ type: ComponentType.TextDisplay, content: "Your card" }],
						accessory: {
							type: ComponentType.Thumbnail,
							media: { url: "https://cdn.discordapp.com/attachments/1/2/thumb.png" },
							description: "Card",
						},
					},
					{
						type: ComponentType.ActionRow,
						components: [
							{
								type: ComponentType.Button,
								style: ButtonStyle.Link,
								label: "Docs",
								url: "https://testify.example/docs",
							},
						],
					},
				],
			},
		] as never,
	});
	const automod = apiMessage(bot, { type: MessageType.AutoModerationAction, content: "" });
	const leftover = apiMessage(drifter, { content: "@everyone read <#400000000000000001>", mention_everyone: true });
	// The older message is what the late reply answers; it sits before the transcript's window, so it is not sent.
	void older;
	return [welcome, asked, reply, lateReply, command, pin, thanks, panel, automod, leftover];
}
