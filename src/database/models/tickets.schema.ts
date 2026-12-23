import { model, Schema } from "mongoose";

export interface TicketSetupRecord {
	guildId: string;
	/** Absent on a record saved before turning tickets off kept it, and then on. */
	enabled?: boolean;
	channelId: string;
	categoryId: string;
	transcriptChannelId: string;
	handlerRoleId: string;
	everyoneRoleId: string;
	description: string;
	buttonLabel: string;
	buttonEmoji: string;
	messageId: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const ticketSetupSchema = new Schema<TicketSetupRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		enabled: { type: Boolean, default: true },
		channelId: { type: String, required: true },
		categoryId: { type: String, required: true },
		transcriptChannelId: { type: String, required: true },
		handlerRoleId: { type: String, required: true },
		everyoneRoleId: { type: String, required: true },
		description: { type: String, required: true, default: "Click the button below to open a ticket." },
		buttonLabel: { type: String, required: true, default: "Create ticket" },
		buttonEmoji: { type: String, required: true, default: "🎫" },
		messageId: { type: String, default: null },
	},
	{ timestamps: true },
);

export const TicketSetup = model<TicketSetupRecord>("TicketSetup", ticketSetupSchema);

export interface TicketRecord {
	guildId: string;
	ownerId: string;
	memberIds: string[];
	ticketId: string;
	channelId: string;
	isLocked: boolean;
	isClaimed: boolean;
	claimedById: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const ticketSchema = new Schema<TicketRecord>(
	{
		guildId: { type: String, required: true },
		ownerId: { type: String, required: true },
		memberIds: { type: [String], required: true, default: [] },
		ticketId: { type: String, required: true },
		channelId: { type: String, required: true, unique: true },
		isLocked: { type: Boolean, required: true, default: false },
		isClaimed: { type: Boolean, required: true, default: false },
		claimedById: { type: String, default: null },
	},
	{ timestamps: true },
);

ticketSchema.index({ guildId: 1, ownerId: 1 });
ticketSchema.index({ guildId: 1, ticketId: 1 }, { unique: true });

export const Ticket = model<TicketRecord>("Ticket", ticketSchema);

/**
 * What lists a closed ticket on the dashboard and finds its transcript: the words are in the file the bot posted to
 * `channelId`, read from Discord when someone who can see that channel opens it.
 */
export interface TicketTranscriptRecord {
	guildId: string;
	ticketId: string;
	ownerId: string;
	ownerName: string;
	claimedById: string | null;
	claimedByName: string | null;
	closedById: string;
	closedByName: string;
	channelId: string;
	messageId: string;
	messageCount: number;
	closedAt: Date;
	/** `TRANSCRIPT_LIMITS.keepDays` after it closed, when MongoDB deletes it; the post in Discord stays. */
	expiresAt: Date;
	createdAt: Date;
	updatedAt: Date;
}

const ticketTranscriptSchema = new Schema<TicketTranscriptRecord>(
	{
		guildId: { type: String, required: true },
		ticketId: { type: String, required: true },
		ownerId: { type: String, required: true },
		ownerName: { type: String, required: true },
		claimedById: { type: String, default: null },
		claimedByName: { type: String, default: null },
		closedById: { type: String, required: true },
		closedByName: { type: String, required: true },
		channelId: { type: String, required: true },
		messageId: { type: String, required: true },
		messageCount: { type: Number, required: true, min: 0 },
		closedAt: { type: Date, required: true },
		expiresAt: { type: Date, required: true },
	},
	{ timestamps: true },
);

ticketTranscriptSchema.index({ guildId: 1, closedAt: -1 });
ticketTranscriptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const TicketTranscript = model<TicketTranscriptRecord>("TicketTranscript", ticketTranscriptSchema);
