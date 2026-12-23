import {
	type APIButtonComponent,
	type APIMessageTopLevelComponent,
	type APIUnfurledMediaItem,
	type Attachment,
	ButtonStyle,
	type Client,
	ComponentType,
	type Embed,
	type Guild,
	type GuildMember,
	type Message,
	MessageReferenceType,
	MessageType,
	SeparatorSpacingSize,
	StickerFormatType,
	type TextChannel,
	type User,
} from "discord.js";
import { type TicketRecord } from "@database/models/tickets.schema";
import { shownIn } from "@lib/discord/forwards.util";
import { fetchRaw } from "@lib/infra/http.util";
import {
	messageText,
	SAVED_IMAGE,
	type TicketTranscript,
	ticketTranscript,
	TRANSCRIPT_LIMITS,
	type TranscriptAttachment,
	type TranscriptButton,
	type TranscriptComponent,
	type TranscriptEmbed,
	type TranscriptEmoji,
	type TranscriptImages,
	type TranscriptMessage,
} from "@testify/shared";

/** Each kept message type, and how a transcript draws it: as a message, or as one of Discord's own notices. */
const KINDS = new Map<MessageType, TranscriptMessage["kind"]>([
	[MessageType.Default, "default"],
	[MessageType.Reply, "default"],
	[MessageType.ChatInputCommand, "default"],
	[MessageType.ContextMenuCommand, "default"],
	[MessageType.ChannelPinnedMessage, "pin"],
	[MessageType.UserJoin, "join"],
	[MessageType.GuildBoost, "boost"],
	[MessageType.GuildBoostTier1, "boost"],
	[MessageType.GuildBoostTier2, "boost"],
	[MessageType.GuildBoostTier3, "boost"],
	[MessageType.ThreadCreated, "thread"],
]);

/** Where Discord serves attachments; the dashboard downloads a transcript file from nowhere else. */
const DISCORD_FILE_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

const PAGE = 100;

/** People a transcript names but no message brought along, looked up one request each, so only so many. */
const MAX_LOOKUPS = 25;

/** Cut by code point, so a cut never leaves half an emoji behind. */
function clip(text: string | null | undefined, max: number): string {
	const value = text ?? "";
	if (value.length <= max) return value;
	const cut = value.slice(0, max);
	return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
}

const clipOrNull = (text: string | null | undefined, max: number): string | null =>
	text === null || text === undefined || text === "" ? null : clip(text, max);

const dimension = (value: number | null | undefined): number | null =>
	typeof value === "number" && Number.isInteger(value) && value >= 0 ? Math.min(value, 100_000) : null;

const BUTTON_STYLES: Record<ButtonStyle, TranscriptButton["style"]> = {
	[ButtonStyle.Primary]: "primary",
	[ButtonStyle.Secondary]: "secondary",
	[ButtonStyle.Success]: "success",
	[ButtonStyle.Danger]: "danger",
	[ButtonStyle.Link]: "link",
	[ButtonStyle.Premium]: "premium",
};

function emojiOf(emoji: { id?: string | null; name?: string | null; animated?: boolean | null } | null | undefined) {
	if (emoji === null || emoji === undefined) return null;
	if ((emoji.name ?? "") === "" && (emoji.id ?? null) === null) return null;
	return {
		id: emoji.id !== undefined && emoji.id !== null && /^\d{17,20}$/.test(emoji.id) ? emoji.id : null,
		name: clip(emoji.name ?? "emoji", 64),
		animated: emoji.animated === true,
	} satisfies TranscriptEmoji;
}

function buttonOf(button: APIButtonComponent): TranscriptButton {
	return {
		type: "button",
		label: "label" in button ? clipOrNull(button.label, 80) : null,
		style: BUTTON_STYLES[button.style],
		emoji: "emoji" in button ? emojiOf(button.emoji) : null,
		url: button.style === ButtonStyle.Link ? clipOrNull(button.url, 2_048) : null,
		disabled: button.disabled === true,
	};
}

function mediaOf(item: { media: APIUnfurledMediaItem; description?: string | null; spoiler?: boolean }) {
	return {
		url: clip(item.media.proxy_url ?? item.media.url, 2_048),
		description: clipOrNull(item.description, 1_024),
		spoiler: item.spoiler === true,
	};
}

type InContainer = Exclude<TranscriptComponent, { type: "container" }>;

/** Discord's components as data, by type: the rows of buttons under a message and a Components V2 layout alike. */
function componentOf(raw: APIMessageTopLevelComponent): TranscriptComponent | null {
	switch (raw.type) {
		case ComponentType.ActionRow:
			return {
				type: "row",
				items: raw.components.slice(0, 5).map((item) =>
					item.type === ComponentType.Button
						? buttonOf(item)
						: {
								type: "select" as const,
								placeholder: clipOrNull(item.placeholder, 150),
								disabled: item.disabled === true,
							},
				),
			};
		case ComponentType.TextDisplay:
			return { type: "text", content: clip(raw.content, 4_000) };
		case ComponentType.Separator:
			return { type: "separator", divider: raw.divider !== false, large: raw.spacing === SeparatorSpacingSize.Large };
		case ComponentType.Section:
			return {
				type: "section",
				texts: raw.components.slice(0, 3).map((text) => clip(text.content, 4_000)),
				accessory:
					raw.accessory.type === ComponentType.Button
						? buttonOf(raw.accessory)
						: { type: "thumbnail", image: mediaOf(raw.accessory) },
			};
		case ComponentType.MediaGallery:
			return { type: "gallery", items: raw.items.slice(0, 10).map(mediaOf) };
		case ComponentType.File:
			return { type: "file", name: clip(raw.file.url.replace(/^attachment:\/\//, ""), 1_024) };
		case ComponentType.Container:
			return {
				type: "container",
				accent: raw.accent_color ?? null,
				spoiler: raw.spoiler === true,
				children: raw.components
					.map((child) => componentOf(child))
					.filter((child): child is InContainer => child !== null && child.type !== "container")
					.slice(0, 40),
			};
		default:
			return null;
	}
}

function embedOf(embed: Embed): TranscriptEmbed {
	const picture = (image: { url: string; proxyURL?: string; width?: number; height?: number } | null) =>
		image === null
			? null
			: {
					url: clip(image.proxyURL ?? image.url, 2_048),
					width: dimension(image.width),
					height: dimension(image.height),
				};
	return {
		color: embed.color,
		author:
			embed.author === null
				? null
				: {
						name: clip(embed.author.name, 256),
						url: clipOrNull(embed.author.url, 2_048),
						icon: clipOrNull(embed.author.proxyIconURL ?? embed.author.iconURL, 2_048),
					},
		title: clipOrNull(embed.title, 256),
		url: clipOrNull(embed.url, 2_048),
		description: clipOrNull(embed.description, 4_096),
		fields: embed.fields.slice(0, 25).map((field) => ({
			name: clip(field.name, 256),
			value: clip(field.value, 1_024),
			inline: field.inline ?? false,
		})),
		image: picture(embed.image),
		thumbnail: picture(embed.thumbnail),
		footer:
			embed.footer === null
				? null
				: {
						text: clip(embed.footer.text, 2_048),
						icon: clipOrNull(embed.footer.proxyIconURL ?? embed.footer.iconURL, 2_048),
					},
		timestamp: embed.timestamp === null ? null : new Date(embed.timestamp).toISOString(),
	};
}

function attachmentOf(attachment: Attachment): TranscriptAttachment {
	return {
		name: clip(attachment.name, 1_024),
		url: clip(attachment.url, 2_048),
		size: attachment.size,
		contentType: clipOrNull(attachment.contentType, 255),
		width: dimension(attachment.width),
		height: dimension(attachment.height),
		description: clipOrNull(attachment.description, 1_024),
		spoiler: attachment.spoiler,
	};
}

const STICKER_FORMATS: Record<StickerFormatType, TranscriptMessage["stickers"][number]["format"]> = {
	[StickerFormatType.PNG]: "png",
	[StickerFormatType.APNG]: "apng",
	[StickerFormatType.Lottie]: "lottie",
	[StickerFormatType.GIF]: "gif",
};

function componentsOf(message: Pick<Message, "components">): TranscriptComponent[] {
	return message.components
		.map((component) => componentOf(component.toJSON()))
		.filter((component): component is TranscriptComponent => component !== null)
		.slice(0, 40);
}

function wordsOf(message: Message): string {
	const shown = shownIn(message);
	return messageText({ content: shown.content, components: componentsOf(shown) });
}

function messageOf(message: Message, kind: TranscriptMessage["kind"]): TranscriptMessage {
	const shown = shownIn(message);
	const answers =
		message.reference?.channelId === message.channelId && message.reference.type !== MessageReferenceType.Forward;
	const original =
		answers && kind === "default" && message.reference?.messageId !== undefined
			? message.channel.messages.cache.get(message.reference.messageId)
			: undefined;
	// Discord sends the command's name only on the older field; the newer one says who ran it and nothing more.
	const command = message.interaction ?? null;
	const ranBy = message.interactionMetadata?.user ?? command?.user ?? null;

	return {
		id: message.id,
		authorId: message.author.id,
		createdAt: message.createdAt.toISOString(),
		editedAt: message.editedAt?.toISOString() ?? null,
		kind,
		content: clip(shown.content, 4_000),
		command: ranBy === null ? null : { name: clip(command?.commandName ?? "", 100), userId: ranBy.id },
		attachments: [...shown.attachments.values()].slice(0, 10).map(attachmentOf),
		embeds: shown.embeds.slice(0, 10).map(embedOf),
		components: componentsOf(shown),
		reactions: [...message.reactions.cache.values()].slice(0, 20).flatMap((reaction) => {
			const emoji = emojiOf(reaction.emoji);
			return emoji === null || reaction.count < 1 ? [] : [{ emoji, count: reaction.count }];
		}),
		stickers: [...shown.stickers.values()]
			.slice(0, 3)
			.map((sticker) => ({ id: sticker.id, name: clip(sticker.name, 64), format: STICKER_FORMATS[sticker.format] })),
		replyTo: answers ? (message.reference?.messageId ?? null) : null,
		reply:
			original === undefined
				? null
				: {
						authorId: original.author.id,
						content: clip(wordsOf(original), 200),
					},
		mentionsEveryone: message.mentions.everyone,
	};
}

/** The newest `maxMessages`, oldest first, and whether the channel held any before them. */
async function newestMessages(channel: TextChannel): Promise<{ messages: Message[]; earlierLeftOut: boolean }> {
	const fetched: Message[] = [];
	let before: string | undefined;

	for (;;) {
		const page = await channel.messages.fetch({ limit: PAGE, ...(before === undefined ? {} : { before }) });
		fetched.push(...page.values());
		const cut = fetched.length > TRANSCRIPT_LIMITS.maxMessages;
		if (page.size < PAGE || cut) {
			return { messages: fetched.slice(0, TRANSCRIPT_LIMITS.maxMessages).reverse(), earlierLeftOut: cut };
		}
		before = page.lastKey();
	}
}

const byteLength = (data: TicketTranscript): number => Buffer.byteLength(JSON.stringify(data));

/** Every `<@id>`, `<@&id>` and `<#id>` in text a transcript shows, which it names from the server as it was. */
function mentionedIn(texts: string[]): { users: Set<string>; roles: Set<string>; channels: Set<string> } {
	const found = { users: new Set<string>(), roles: new Set<string>(), channels: new Set<string>() };
	for (const text of texts) {
		for (const [, kind, id] of text.matchAll(/<(@!?|@&|#)(\d{17,20})>/g)) {
			if (id === undefined) continue;
			if (kind === "@&") found.roles.add(id);
			else if (kind === "#") found.channels.add(id);
			else found.users.add(id);
		}
	}
	return found;
}

function textsOf(message: TranscriptMessage): string[] {
	return [
		messageText(message),
		...message.embeds.flatMap((embed) => [
			embed.description ?? "",
			embed.title ?? "",
			...embed.fields.flatMap((field) => [field.name, field.value]),
		]),
	];
}

/**
 * Everything a reader of the transcript needs to draw it as Discord drew the channel: names, role colours and
 * avatars as the server showed them, since the channel is deleted once the ticket closes.
 */
export async function captureTranscript(
	channel: TextChannel,
	ticket: TicketRecord,
	closedBy: User,
	closedAt: Date = new Date(),
): Promise<TicketTranscript> {
	const guild: Guild = channel.guild;
	const { messages, earlierLeftOut } = await newestMessages(channel);

	const people: TicketTranscript["people"] = {};
	const addPerson = (user: User, member?: GuildMember | null): void => {
		if (people[user.id] !== undefined) return;
		const shown = member ?? guild.members.cache.get(user.id) ?? null;
		people[user.id] = {
			name: clip(shown?.displayName ?? user.displayName, 100),
			username: clip(user.username, 32),
			avatar: clipOrNull((shown ?? user).displayAvatarURL({ extension: "webp", size: 64 }), 2_048),
			bot: user.bot === true,
			color: shown?.displayColor ?? 0,
		};
	};

	const kept: TranscriptMessage[] = [];
	for (const message of messages) {
		const kind = KINDS.get(message.type);
		if (kind === undefined) continue;
		addPerson(message.author, message.member);
		for (const [userId, user] of message.mentions.users) addPerson(user, message.mentions.members?.get(userId));
		const ranBy = message.interactionMetadata?.user ?? message.interaction?.user;
		if (ranBy !== undefined) addPerson(ranBy);
		const transcribed = messageOf(message, kind);
		if (transcribed.reply?.authorId !== null && transcribed.reply?.authorId !== undefined) {
			const original = channel.messages.cache.get(transcribed.replyTo ?? "");
			if (original !== undefined) addPerson(original.author, original.member);
		}
		kept.push(transcribed);
	}

	addPerson(closedBy);
	const mentioned = mentionedIn(kept.flatMap(textsOf));
	const wanted = [...new Set([ticket.ownerId, ticket.claimedById, ...mentioned.users])].filter(
		(userId): userId is string => userId !== null && people[userId] === undefined,
	);
	for (const userId of wanted.slice(0, MAX_LOOKUPS)) {
		const member = guild.members.cache.get(userId);
		const user = member?.user ?? (await channel.client.users.fetch(userId).catch(() => null));
		if (user !== null) addPerson(user, member);
	}

	const roles: TicketTranscript["roles"] = {};
	for (const roleId of mentioned.roles) {
		const role = guild.roles.cache.get(roleId);
		if (role !== undefined) roles[roleId] = { name: clip(role.name, 100), color: role.colors.primaryColor };
	}
	const channels: TicketTranscript["channels"] = {};
	for (const channelId of mentioned.channels) {
		const named = guild.channels.cache.get(channelId);
		if (named !== undefined) channels[channelId] = clip(named.name, 100);
	}

	const data: TicketTranscript = {
		version: 1,
		guildId: guild.id,
		guildName: clip(guild.name, 100),
		guildIcon: clipOrNull(guild.iconURL({ extension: "webp", size: 128 }), 2_048),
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
		messages: kept,
	};

	// The earliest go first: what was said last is what explains why the ticket closed.
	while (data.messages.length > 0 && byteLength(data) > TRANSCRIPT_LIMITS.maxDataBytes) {
		data.messages.splice(0, Math.max(1, Math.ceil(data.messages.length / 10)));
		data.earlierLeftOut = true;
	}

	return data;
}

const DATA_OPEN = '<script type="application/json" id="testify-transcript">';
const DATA_CLOSE = "</script>";
const PICTURES_OPEN = '<style id="testify-pictures">';
const PICTURES_CLOSE = "</style>";
const PICTURE_RULE = /^\.p-([\da-f]{16})\{background-image:url\("([^"]+)"\)\}$/;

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

/** Each saved picture once, as a class the page draws it with wherever it appears. */
export function embeddedPictures(images: TranscriptImages): string {
	const rules = Object.entries(images)
		.filter(([key, uri]) => /^[\da-f]{16}$/.test(key) && SAVED_IMAGE.test(uri))
		.map(([key, uri]) => `.p-${key}{background-image:url("${uri}")}`);
	return `${PICTURES_OPEN}\n${rules.join("\n")}\n${PICTURES_CLOSE}`;
}

function picturesIn(html: string): TranscriptImages {
	const images: TranscriptImages = {};
	const start = html.indexOf(PICTURES_OPEN);
	if (start === -1) return images;
	const end = html.indexOf(PICTURES_CLOSE, start + PICTURES_OPEN.length);
	if (end === -1) return images;
	for (const line of html.slice(start + PICTURES_OPEN.length, end).split("\n")) {
		const [, key, uri] = PICTURE_RULE.exec(line) ?? [];
		if (key !== undefined && uri !== undefined && SAVED_IMAGE.test(uri)) images[key] = uri;
	}
	return images;
}

interface TranscriptFile {
	transcript: TicketTranscript;
	images: TranscriptImages;
}

/** The data and pictures a transcript file carries, or null for a file that is not one the bot wrote. */
export function readTranscriptFile(html: string): TranscriptFile | null {
	const start = html.indexOf(DATA_OPEN);
	if (start === -1) return null;
	const end = html.indexOf(DATA_CLOSE, start + DATA_OPEN.length);
	if (end === -1) return null;

	try {
		const parsed = ticketTranscript.safeParse(JSON.parse(html.slice(start + DATA_OPEN.length, end)));
		return parsed.success ? { transcript: parsed.data, images: picturesIn(html) } : null;
	} catch {
		return null;
	}
}

export function transcriptFileName(ticketId: string): string {
	return `ticket-${ticketId.replace(/[^\w-]/g, "")}.html`;
}

export type TranscriptRead = ({ found: true } & TranscriptFile) | { found: false; reason: "gone" | "unreadable" };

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

	const read = readTranscriptFile(await response.text());
	if (read?.transcript.guildId !== record.guildId || read.transcript.ticketId !== record.ticketId) {
		return { found: false, reason: "unreadable" };
	}
	return { found: true, ...read };
}
