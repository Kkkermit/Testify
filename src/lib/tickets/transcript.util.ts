import {
	type Attachment,
	type Client,
	type Embed,
	type Guild,
	type GuildMember,
	type Message,
	MessageFlags,
	MessageType,
	type TextChannel,
	TextDisplayComponent,
	type User,
} from "discord.js";
import { type TicketRecord } from "@database/models/tickets.schema";
import { fetchRaw } from "@lib/infra/http.util";
import {
	type TicketTranscript,
	ticketTranscript,
	TRANSCRIPT_LIMITS,
	type TranscriptEmbed,
	type TranscriptMessage,
} from "@testify/shared";

/**
 * A ticket's messages as data: written into the transcript file the bot posts, and read back out of that file when
 * the dashboard opens it. Nothing here keeps the words anywhere but that file.
 */

/** Messages a person wrote or a command answered; pins, joins and boosts are Discord's own notices. */
const KEPT_TYPES = new Set([
	MessageType.Default,
	MessageType.Reply,
	MessageType.ChatInputCommand,
	MessageType.ContextMenuCommand,
]);

/** Where Discord serves attachments and avatars; the dashboard downloads a transcript from nowhere else. */
const DISCORD_FILE_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

const PAGE = 100;

const clip = (text: string | null | undefined, max: number): string => (text ?? "").slice(0, max);
const clipOrNull = (text: string | null | undefined, max: number): string | null =>
	text === null || text === undefined || text === "" ? null : text.slice(0, max);

function displayName(user: User, member: GuildMember | null | undefined): string {
	return clip(member?.displayName ?? user.globalName ?? user.username, 100);
}

/** The text a Components V2 message shows, which Discord keeps in its text displays rather than its content. */
function displayedText(message: Message): string {
	if (!message.flags.has(MessageFlags.IsComponentsV2)) return message.content;
	const texts: string[] = [];
	const walk = (components: readonly object[]): void => {
		for (const component of components) {
			if (component instanceof TextDisplayComponent) texts.push(component.content);
			if ("components" in component && Array.isArray(component.components)) walk(component.components as object[]);
		}
	};
	walk(message.components);
	return texts.join("\n\n");
}

function embedOf(embed: Embed): TranscriptEmbed {
	return {
		color: embed.color,
		author: clipOrNull(embed.author?.name, 256),
		title: clipOrNull(embed.title, 256),
		url: clipOrNull(embed.url, 2_048),
		description: clipOrNull(embed.description, 4_096),
		fields: embed.fields.slice(0, 25).map((field) => ({
			name: clip(field.name, 256),
			value: clip(field.value, 1_024),
			inline: field.inline ?? false,
		})),
		footer: clipOrNull(embed.footer?.text, 2_048),
		image: clipOrNull(embed.image?.url ?? embed.thumbnail?.url, 2_048),
	};
}

function attachmentOf(attachment: Attachment): TranscriptMessage["attachments"][number] {
	return {
		name: clip(attachment.name, 1_024),
		url: clip(attachment.url, 2_048),
		size: attachment.size,
		contentType: clipOrNull(attachment.contentType, 255),
	};
}

function messageOf(message: Message): TranscriptMessage {
	return {
		id: message.id,
		authorId: message.author.id,
		createdAt: message.createdAt.toISOString(),
		editedAt: message.editedAt?.toISOString() ?? null,
		content: clip(displayedText(message), 4_000),
		attachments: [...message.attachments.values()].slice(0, 10).map(attachmentOf),
		embeds: message.embeds.slice(0, 10).map(embedOf),
		stickers: [...message.stickers.values()].slice(0, 3).map((sticker) => clip(sticker.name, 64)),
		replyTo:
			message.reference !== null && message.reference.channelId === message.channelId
				? (message.reference.messageId ?? null)
				: null,
	};
}

/** The newest `maxMessages`, oldest first, and whether the channel held any before them. */
async function newestMessages(channel: TextChannel): Promise<{ messages: Message[]; earlierLeftOut: boolean }> {
	const fetched: Message[] = [];
	let before: string | undefined;

	while (fetched.length < TRANSCRIPT_LIMITS.maxMessages) {
		const page = await channel.messages.fetch({ limit: PAGE, ...(before === undefined ? {} : { before }) });
		fetched.push(...page.values());
		if (page.size < PAGE) return { messages: fetched.reverse(), earlierLeftOut: false };
		before = page.lastKey();
	}

	return { messages: fetched.slice(0, TRANSCRIPT_LIMITS.maxMessages).reverse(), earlierLeftOut: true };
}

const byteLength = (data: TicketTranscript): number => Buffer.byteLength(JSON.stringify(data));

/**
 * Everything a reader of the transcript needs to draw it, including the names behind every mention, since the
 * channel is deleted once the ticket closes.
 */
export async function captureTranscript(
	channel: TextChannel,
	ticket: TicketRecord,
	closedBy: User,
	closedAt: Date = new Date(),
): Promise<TicketTranscript> {
	const guild: Guild = channel.guild;
	const { messages, earlierLeftOut } = await newestMessages(channel);
	const kept = messages.filter((message) => KEPT_TYPES.has(message.type));

	const people: TicketTranscript["people"] = {};
	const roles: TicketTranscript["roles"] = {};
	const channels: TicketTranscript["channels"] = {};
	const addPerson = (user: User, member?: GuildMember | null): void => {
		people[user.id] ??= {
			name: displayName(user, member ?? guild.members.cache.get(user.id)),
			avatar: clipOrNull(user.displayAvatarURL({ extension: "webp", size: 64 }), 2_048),
			bot: user.bot === true,
		};
	};

	for (const message of kept) {
		addPerson(message.author, message.member);
		for (const user of message.mentions.users.values()) addPerson(user);
		for (const role of message.mentions.roles.values()) {
			roles[role.id] = { name: clip(role.name, 100), color: role.colors.primaryColor };
		}
		for (const mentioned of message.mentions.channels.values()) {
			if ("name" in mentioned && typeof mentioned.name === "string") channels[mentioned.id] = clip(mentioned.name, 100);
		}
	}
	addPerson(closedBy);
	for (const id of [ticket.ownerId, ticket.claimedById]) {
		if (id === null || people[id] !== undefined) continue;
		const user = await channel.client.users.fetch(id).catch(() => null);
		if (user !== null) addPerson(user);
	}

	const data: TicketTranscript = {
		version: 1,
		guildId: guild.id,
		guildName: clip(guild.name, 100),
		ticketId: clip(ticket.ticketId, 32),
		channelName: clip(channel.name, 100),
		ownerId: ticket.ownerId,
		openedAt: ticket.createdAt.toISOString(),
		closedAt: closedAt.toISOString(),
		closedById: closedBy.id,
		claimedById: ticket.claimedById,
		earlierLeftOut,
		people,
		roles,
		channels,
		messages: kept.map(messageOf),
	};

	// The earliest go first: what was said last is what explains why the ticket closed.
	while (data.messages.length > 0 && byteLength(data) > TRANSCRIPT_LIMITS.maxDataBytes) {
		data.messages.splice(0, Math.max(1, Math.ceil(data.messages.length / 10)));
		data.earlierLeftOut = true;
	}

	return data;
}

// ── In and out of the file ───────────────────────────────────────────────────────────────────────────────────────────

const DATA_OPEN = '<script type="application/json" id="testify-transcript">';
const DATA_CLOSE = "</script>";

/** JSON with nothing in it that can end the script element or a line, so the page stays one page. */
export function embeddedData(data: TicketTranscript): string {
	const json = JSON.stringify(data)
		.replace(/</g, "\\u003c")
		.replace(/>/g, "\\u003e")
		.replace(/&/g, "\\u0026")
		.replace(/\u2028/g, "\\u2028")
		.replace(/\u2029/g, "\\u2029");
	return `${DATA_OPEN}${json}${DATA_CLOSE}`;
}

/** The data a transcript file carries, or null for a file that is not one the bot wrote. */
export function readTranscriptFile(html: string): TicketTranscript | null {
	const start = html.indexOf(DATA_OPEN);
	if (start === -1) return null;
	const end = html.indexOf(DATA_CLOSE, start + DATA_OPEN.length);
	if (end === -1) return null;

	try {
		const parsed = ticketTranscript.safeParse(JSON.parse(html.slice(start + DATA_OPEN.length, end)));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export function transcriptFileName(ticketId: string): string {
	return `ticket-${ticketId.replace(/[^\w-]/g, "")}.html`;
}

export type TranscriptRead =
	{ found: true; transcript: TicketTranscript } | { found: false; reason: "gone" | "unreadable" };

/**
 * Downloads a transcript the bot posted, from the post the record names. Only the bot's own post, only a file on
 * Discord's own hosts, and only data for this ticket in this server: anybody can post a file called the same.
 */
export async function readPostedTranscript(
	client: Client,
	record: { guildId: string; ticketId: string; channelId: string; messageId: string },
): Promise<TranscriptRead> {
	const channel = await client.channels.fetch(record.channelId).catch(() => null);
	if (channel === null || !channel.isTextBased() || channel.isDMBased() || channel.guildId !== record.guildId) {
		return { found: false, reason: "gone" };
	}

	const message = await channel.messages.fetch(record.messageId).catch(() => null);
	if (message === null || message.author.id !== client.user?.id) return { found: false, reason: "gone" };

	const file = message.attachments.find((attachment) => attachment.name === transcriptFileName(record.ticketId));
	if (file === undefined) return { found: false, reason: "gone" };
	if (file.size > TRANSCRIPT_LIMITS.maxFileBytes || !DISCORD_FILE_HOSTS.has(new URL(file.url).hostname)) {
		return { found: false, reason: "unreadable" };
	}

	const response = await fetchRaw("discord-cdn", file.url, { recorded: false });
	const declared = Number(response.headers.get("content-length") ?? "0");
	if (declared > TRANSCRIPT_LIMITS.maxFileBytes) return { found: false, reason: "unreadable" };

	const transcript = readTranscriptFile(await response.text());
	if (transcript?.guildId !== record.guildId || transcript.ticketId !== record.ticketId) {
		return { found: false, reason: "unreadable" };
	}
	return { found: true, transcript };
}
