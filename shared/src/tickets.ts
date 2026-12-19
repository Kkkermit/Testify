import { z } from "zod";
import { type Problem, problem } from "./problems";
import { plainLine, plainText } from "./text";

export const TICKET_LIMITS = { maxDescription: 1_000, maxButtonLabel: 40 } as const;

const snowflake = z.string().regex(/^\d{17,20}$/, "is not an ID");

export interface TicketSettings {
	enabled: boolean;
	panelChannelId: string | null;
	categoryId: string | null;
	transcriptChannelId: string | null;
	staffRoleId: string | null;
	description: string;
	buttonLabel: string;
	posted: boolean;
	openTickets: number;
}

export const ticketPatch = z
	.object({
		panelChannelId: snowflake,
		categoryId: snowflake,
		transcriptChannelId: snowflake,
		staffRoleId: snowflake,
		description: plainText(1, TICKET_LIMITS.maxDescription),
		buttonLabel: plainLine(1, TICKET_LIMITS.maxButtonLabel),
		/** Posting is its own decision: choosing a channel must not drop a panel into it. */
		publish: z.boolean(),
	})
	.partial();

export type TicketPatch = z.infer<typeof ticketPatch>;

interface TicketDestinations {
	panelChannelId: string | null;
	categoryId: string | null;
	transcriptChannelId: string | null;
	staffRoleId: string | null;
}

export function ticketMissing(draft: TicketDestinations): Problem[] {
	return [
		draft.panelChannelId === null ? problem("ticket.panelChannel") : null,
		draft.categoryId === null ? problem("ticket.category") : null,
		draft.transcriptChannelId === null ? problem("ticket.transcriptChannel") : null,
		draft.staffRoleId === null ? problem("ticket.staffRole") : null,
	].filter((missing) => missing !== null);
}

export function ticketBlocked(draft: TicketDestinations): Problem | null {
	return ticketMissing(draft)[0] ?? null;
}

export interface OpenTicket {
	channelId: string;
	/** Null once the channel has gone without the record noticing. */
	channelName: string | null;
	ticketId: string;
	ownerId: string;
	ownerName: string;
	claimedById: string | null;
	claimedByName: string | null;
	isLocked: boolean;
	openedAt: string;
}

export interface OpenTicketList {
	tickets: OpenTicket[];
	/** Closing asks for the ticket staff role, as the Close button does inside Discord. */
	canClose: boolean;
}

export const openTicketParams = z.object({
	guildId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
	channelId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
});

/**
 * A closed ticket's transcript. Its words live in the file the bot posts to the server's transcript channel, where
 * the dashboard reads them; the bot keeps only what lists it, for `keepDays`.
 */
export const TRANSCRIPT_LIMITS = {
	keepDays: 90,
	/** The newest messages kept; the file says when there were earlier ones. */
	maxMessages: 1_000,
	/** The data's size before the earliest messages are dropped, so the file stays inside Discord's upload limit. */
	maxDataBytes: 2_500_000,
	/** The largest file the dashboard will download from Discord to read. */
	maxFileBytes: 9_000_000,
	listed: 50,
} as const;

const id = z.string().regex(/^\d{17,20}$/);
const shortText = (max: number) => z.string().max(max);
const optionalUrl = z.string().max(2_048).nullable();

const transcriptEmbed = z.object({
	color: z.number().int().min(0).max(0xffffff).nullable(),
	author: shortText(256).nullable(),
	title: shortText(256).nullable(),
	url: optionalUrl,
	description: shortText(4_096).nullable(),
	fields: z.array(z.object({ name: shortText(256), value: shortText(1_024), inline: z.boolean() })).max(25),
	footer: shortText(2_048).nullable(),
	image: optionalUrl,
});

const transcriptMessage = z.object({
	id,
	authorId: id,
	createdAt: z.string().datetime(),
	editedAt: z.string().datetime().nullable(),
	content: shortText(4_000),
	attachments: z
		.array(
			z.object({
				name: shortText(1_024),
				url: z.string().max(2_048),
				size: z.number().int().min(0),
				contentType: shortText(255).nullable(),
			}),
		)
		.max(10),
	embeds: z.array(transcriptEmbed).max(10),
	stickers: z.array(shortText(64)).max(3),
	replyTo: id.nullable(),
});

/** Who a transcript names: an author, or somebody a message mentions. */
const transcriptPerson = z.object({ name: shortText(100), avatar: optionalUrl, bot: z.boolean() });

export const ticketTranscript = z.object({
	version: z.literal(1),
	guildId: id,
	guildName: shortText(100),
	ticketId: shortText(32),
	channelName: shortText(100),
	ownerId: id,
	openedAt: z.string().datetime(),
	closedAt: z.string().datetime(),
	closedById: id,
	claimedById: id.nullable(),
	/** Whether the ticket had earlier messages than these, past `maxMessages` or the size limit. */
	earlierLeftOut: z.boolean(),
	people: z.record(id, transcriptPerson),
	roles: z.record(id, z.object({ name: shortText(100), color: z.number().int().min(0).max(0xffffff) })),
	channels: z.record(id, shortText(100)),
	messages: z.array(transcriptMessage).max(TRANSCRIPT_LIMITS.maxMessages),
});

export type TicketTranscript = z.infer<typeof ticketTranscript>;
export type TranscriptMessage = TicketTranscript["messages"][number];
export type TranscriptEmbed = TranscriptMessage["embeds"][number];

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
	discordUrl: string;
	/** Deleting asks Manage Messages in the transcript channel, as deleting the bot's post there would. */
	canDelete: boolean;
}

export const transcriptParams = z.object({
	guildId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
	transcriptId: z.string().regex(/^[a-f\d]{24}$/, "is not a transcript"),
});
