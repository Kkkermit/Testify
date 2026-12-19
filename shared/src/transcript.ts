import { z } from "zod";

/**
 * A closed ticket's transcript: the data in the file the bot posts to the server's transcript channel, which the
 * dashboard reads back out of that file. The bot keeps only a record that lists it, for `keepDays`.
 */
export const TRANSCRIPT_LIMITS = {
	keepDays: 30,
	/** The newest messages kept; the file says when there were earlier ones. */
	maxMessages: 1_000,
	/** The data's size before the earliest messages are dropped, so the file stays inside Discord's upload limit. */
	maxDataBytes: 2_500_000,
	/** Every picture saved into the file together, before base64 makes them a third larger. */
	imageBudgetBytes: 4_500_000,
	maxImageBytes: 1_500_000,
	/** A wider picture is saved scaled down to this width. */
	imageWidth: 1_024,
	/** Pictures still downloading after this stay links, so a ticket with many cannot hold its close up. */
	imageDeadlineMs: 20_000,
	/** The largest file the dashboard will download from Discord to read. */
	maxFileBytes: 9_000_000,
	listed: 50,
} as const;

/** Where a transcript's pictures come from: Discord's file hosts and its proxy for pictures on other sites. */
export const TRANSCRIPT_IMAGE_HOSTS: ReadonlySet<string> = new Set([
	"cdn.discordapp.com",
	"media.discordapp.net",
	"images-ext-1.discordapp.net",
	"images-ext-2.discordapp.net",
]);

/** The picture types saved into a file; never SVG, which is a document rather than a picture. */
export const SAVED_IMAGE = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z\d+/]+={0,2}$/;

const id = z.string().regex(/^\d{17,20}$/);
const text = (max: number) => z.string().max(max);
const address = z.string().max(2_048);
const colour = z.number().int().min(0).max(0xffffff);
const dimension = z.number().int().min(0).max(100_000).nullable();
const when = z.string().datetime();

const emoji = z.object({ id: id.nullable(), name: text(64), animated: z.boolean() });

const button = z.object({
	type: z.literal("button"),
	label: text(80).nullable(),
	style: z.enum(["primary", "secondary", "success", "danger", "link", "premium"]),
	emoji: emoji.nullable(),
	url: address.nullable(),
	disabled: z.boolean(),
});
const select = z.object({ type: z.literal("select"), placeholder: text(150).nullable(), disabled: z.boolean() });
const row = z.object({ type: z.literal("row"), items: z.array(z.union([button, select])).max(5) });
const media = z.object({ url: address, description: text(1_024).nullable(), spoiler: z.boolean() });
const textDisplay = z.object({ type: z.literal("text"), content: text(4_000) });
const separator = z.object({ type: z.literal("separator"), divider: z.boolean(), large: z.boolean() });
const thumbnail = z.object({ type: z.literal("thumbnail"), image: media });
const section = z.object({
	type: z.literal("section"),
	texts: z.array(text(4_000)).max(3),
	accessory: z.union([button, thumbnail]).nullable(),
});
const gallery = z.object({ type: z.literal("gallery"), items: z.array(media).max(10) });
const fileComponent = z.object({ type: z.literal("file"), name: text(1_024) });
const inContainer = z.union([row, textDisplay, separator, section, gallery, fileComponent]);
const container = z.object({
	type: z.literal("container"),
	accent: colour.nullable(),
	spoiler: z.boolean(),
	children: z.array(inContainer).max(40),
});
const component = z.union([inContainer, container]);

const embedImage = z.object({ url: address, width: dimension, height: dimension });

const transcriptEmbed = z.object({
	color: colour.nullable(),
	author: z.object({ name: text(256), url: address.nullable(), icon: address.nullable() }).nullable(),
	title: text(256).nullable(),
	url: address.nullable(),
	description: text(4_096).nullable(),
	fields: z.array(z.object({ name: text(256), value: text(1_024), inline: z.boolean() })).max(25),
	image: embedImage.nullable(),
	thumbnail: embedImage.nullable(),
	footer: z.object({ text: text(2_048), icon: address.nullable() }).nullable(),
	timestamp: when.nullable(),
});

const attachment = z.object({
	name: text(1_024),
	url: address,
	size: z.number().int().min(0),
	contentType: text(255).nullable(),
	width: dimension,
	height: dimension,
	description: text(1_024).nullable(),
	spoiler: z.boolean(),
});

const transcriptMessage = z.object({
	id,
	authorId: id,
	createdAt: when,
	editedAt: when.nullable(),
	/** Discord's own notices are drawn as a line of their own, as Discord draws them. */
	kind: z.enum(["default", "pin", "join", "boost", "thread"]),
	content: text(4_000),
	/** The slash command a bot's message answers, and who ran it. */
	command: z.object({ name: text(100), userId: id }).nullable(),
	attachments: z.array(attachment).max(10),
	embeds: z.array(transcriptEmbed).max(10),
	components: z.array(component).max(40),
	reactions: z.array(z.object({ emoji, count: z.number().int().min(1) })).max(20),
	stickers: z.array(z.object({ id, name: text(64), format: z.enum(["png", "apng", "gif", "lottie"]) })).max(3),
	replyTo: id.nullable(),
	/** What the reply answers, kept even when that message is older than the transcript. */
	reply: z.object({ authorId: id.nullable(), content: text(200) }).nullable(),
	mentionsEveryone: z.boolean(),
});

/** Who a transcript names, as the server showed them when it closed: an author, or somebody a message mentions. */
const transcriptPerson = z.object({
	name: text(100),
	username: text(32),
	avatar: address.nullable(),
	bot: z.boolean(),
	/** Their highest coloured role's colour; 0 when no role colours them. */
	color: colour,
});

export const ticketTranscript = z.object({
	version: z.literal(1),
	guildId: id,
	guildName: text(100),
	guildIcon: address.nullable(),
	ticketId: text(32),
	channelName: text(100),
	ownerId: id,
	openedAt: when,
	closedAt: when,
	closedById: id,
	claimedById: id.nullable(),
	/** Whether the ticket had earlier messages than these, past `maxMessages` or the size limit. */
	earlierLeftOut: z.boolean(),
	people: z.record(id, transcriptPerson),
	roles: z.record(id, z.object({ name: text(100), color: colour })),
	channels: z.record(id, text(100)),
	messages: z.array(transcriptMessage).max(TRANSCRIPT_LIMITS.maxMessages),
});

export type TicketTranscript = z.infer<typeof ticketTranscript>;
export type TranscriptMessage = TicketTranscript["messages"][number];
export type TranscriptEmbed = TranscriptMessage["embeds"][number];
export type TranscriptAttachment = TranscriptMessage["attachments"][number];
export type TranscriptComponent = TranscriptMessage["components"][number];
export type TranscriptButton = z.infer<typeof button>;
export type TranscriptEmoji = z.infer<typeof emoji>;
export type TranscriptPerson = TicketTranscript["people"][string];

/** Pictures saved into a transcript file, as data URIs keyed by `imageKey` of the address they were saved from. */
export type TranscriptImages = Record<string, string>;

/** A short key for a picture's address, the same in the bot and the browser, under which the file saves it. */
export function imageKey(url: string): string {
	let first = 0x811c9dc5;
	let second = 0x9747b28c;
	for (let index = 0; index < url.length; index++) {
		const code = url.charCodeAt(index);
		first = Math.imul(first ^ code, 0x01000193) >>> 0;
		second = Math.imul(second ^ code, 0x5bd1e995) >>> 0;
	}
	return `${first.toString(16).padStart(8, "0")}${second.toString(16).padStart(8, "0")}`;
}

export function emojiUrl(emoji: { id: string; animated: boolean }): string {
	return `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? "gif" : "webp"}?size=48`;
}

/** Null for a Lottie sticker, which is an animation script rather than a picture. */
export function stickerUrl(sticker: { id: string; format: string }): string | null {
	if (sticker.format === "lottie") return null;
	return `https://media.discordapp.net/stickers/${sticker.id}.${sticker.format === "gif" ? "gif" : "png"}?size=160`;
}

/**
 * Where to draw a picture from: the copy saved in the file, or else the address itself when it is on a host the
 * reader allows, or nothing.
 */
export function pictureSource(
	url: string | null,
	images: TranscriptImages,
	hosts: ReadonlySet<string> = TRANSCRIPT_IMAGE_HOSTS,
): string | null {
	if (url === null) return null;
	const saved = images[imageKey(url)];
	if (saved !== undefined && SAVED_IMAGE.test(saved)) return saved;
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:" && hosts.has(parsed.hostname) ? parsed.href : null;
	} catch {
		return null;
	}
}

/** Everything a message says in words, its content or a Components V2 message's text displays. */
export function messageText(message: Pick<TranscriptMessage, "content" | "components">): string {
	const texts: string[] = message.content === "" ? [] : [message.content];
	const walk = (components: readonly TranscriptComponent[]): void => {
		for (const component of components) {
			if (component.type === "text") texts.push(component.content);
			if (component.type === "section") texts.push(...component.texts);
			if (component.type === "container") walk(component.children);
		}
	};
	walk(message.components);
	return texts.join("\n");
}

/** One closed ticket on the dashboard's list; the reader opens it only where they can see the channel it went to. */
export interface TranscriptSummary {
	id: string;
	ticketId: string;
	ownerId: string;
	ownerName: string;
	claimedByName: string | null;
	closedByName: string;
	closedAt: string;
	messageCount: number;
	channelId: string;
	/** Null once the channel has gone, or for one the reader cannot see. */
	channelName: string | null;
}

export interface TranscriptList {
	transcripts: TranscriptSummary[];
	/** Transcripts filed in channels the reader cannot see, which Discord would hide from them too. */
	hidden: number;
}

/** A transcript as the dashboard draws it, with where it lives in Discord and whether the reader may delete it. */
export interface TranscriptView {
	summary: TranscriptSummary;
	transcript: TicketTranscript;
	images: TranscriptImages;
	discordUrl: string;
	/** Deleting asks Manage Messages in the transcript channel, as deleting the bot's post there would. */
	canDelete: boolean;
}

export const transcriptParams = z.object({
	guildId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
	transcriptId: z.string().regex(/^[a-f\d]{24}$/, "is not a transcript"),
});
