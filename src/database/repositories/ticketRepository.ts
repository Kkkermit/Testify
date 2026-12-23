import { randomUUID } from "node:crypto";
import { isValidObjectId, Types } from "mongoose";
import { DAY_MS } from "@config/constants";
import {
	Ticket,
	type TicketRecord,
	TicketSetup,
	type TicketSetupRecord,
	TicketTranscript,
	type TicketTranscriptRecord,
} from "@database/models/tickets.schema";
import { UPSERT } from "@database/query.util";
import { TRANSCRIPT_LIMITS } from "@testify/shared";

/** Null while tickets are off; `evenIfOff` reads the set-up kept to close the ones still open and to turn it on again. */
export async function getTicketSetup(guildId: string, { evenIfOff = false } = {}): Promise<TicketSetupRecord | null> {
	return TicketSetup.findOne(evenIfOff ? { guildId } : { guildId, enabled: { $ne: false } })
		.lean<TicketSetupRecord>()
		.exec();
}

export async function saveTicketSetup(
	guildId: string,
	fields: Omit<TicketSetupRecord, "guildId" | "enabled" | "createdAt" | "updatedAt">,
): Promise<TicketSetupRecord> {
	return TicketSetup.findOneAndUpdate(
		{ guildId },
		{ $set: { ...fields, enabled: true } },
		UPSERT,
	).exec() as Promise<TicketSetupRecord>;
}

export async function disableTickets(guildId: string): Promise<boolean> {
	const off = await TicketSetup.updateOne({ guildId, enabled: { $ne: false } }, { $set: { enabled: false } }).exec();
	return off.modifiedCount > 0;
}

export async function countOpenTickets(guildId: string): Promise<number> {
	return Ticket.countDocuments({ guildId }).exec();
}

/** Oldest first, which is the order a queue is worked through. */
export async function listOpenTickets(guildId: string): Promise<TicketRecord[]> {
	return Ticket.find({ guildId }).sort({ createdAt: 1 }).lean<TicketRecord[]>().exec();
}

export async function findOpenTicket(guildId: string, ownerId: string): Promise<TicketRecord | null> {
	return Ticket.findOne({ guildId, ownerId }).lean<TicketRecord>().exec();
}

export async function getTicketByChannel(channelId: string): Promise<TicketRecord | null> {
	return Ticket.findOne({ channelId }).lean<TicketRecord>().exec();
}

export async function createTicket(input: {
	guildId: string;
	ownerId: string;
	channelId: string;
}): Promise<TicketRecord> {
	const doc = await Ticket.create({
		...input,
		ticketId: randomUUID().slice(0, 8),
		memberIds: [input.ownerId],
		isLocked: false,
		isClaimed: false,
		claimedById: null,
	});
	return doc.toObject<TicketRecord>();
}

export async function setTicketLocked(channelId: string, isLocked: boolean): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate({ channelId }, { $set: { isLocked } }, { returnDocument: "after", lean: true })
		.lean<TicketRecord>()
		.exec();
}

/** Conditional claim, so two moderators clicking at once cannot both win. */
export async function claimTicket(channelId: string, moderatorId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate(
		{ channelId, isClaimed: false },
		{ $set: { isClaimed: true, claimedById: moderatorId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<TicketRecord>()
		.exec();
}

export async function addTicketMember(channelId: string, userId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate(
		{ channelId },
		{ $addToSet: { memberIds: userId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<TicketRecord>()
		.exec();
}

export async function removeTicketMember(channelId: string, userId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate(
		{ channelId },
		{ $pull: { memberIds: userId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<TicketRecord>()
		.exec();
}

export async function deleteTicket(channelId: string): Promise<boolean> {
	return (await Ticket.deleteOne({ channelId }).exec()).deletedCount > 0;
}

export type TranscriptRecord = TicketTranscriptRecord & { id: string };

type StoredTranscript = TicketTranscriptRecord & { _id: Types.ObjectId };

const withId = ({ _id, ...record }: StoredTranscript): TranscriptRecord => ({ ...record, id: _id.toHexString() });

/** An id for a transcript before it is recorded, so the post in Discord can link to its page on the dashboard. */
export function newTranscriptId(): string {
	return new Types.ObjectId().toHexString();
}

/** Kept for `keepDays` from the close, so the dashboard lists it that long; the post in Discord is the server's. */
export async function recordTranscript(
	id: string,
	fields: Omit<TicketTranscriptRecord, "expiresAt" | "createdAt" | "updatedAt">,
): Promise<TranscriptRecord> {
	const expiresAt = new Date(fields.closedAt.getTime() + TRANSCRIPT_LIMITS.keepDays * DAY_MS);
	const created = await TicketTranscript.create({ ...fields, _id: id, expiresAt });
	return withId(created.toObject<StoredTranscript>());
}

export async function listTranscripts(guildId: string): Promise<TranscriptRecord[]> {
	const rows = await TicketTranscript.find({ guildId })
		.sort({ closedAt: -1 })
		.limit(TRANSCRIPT_LIMITS.listed)
		.lean<StoredTranscript[]>()
		.exec();
	return rows.map(withId);
}

/** By its id and its server together, so an id from another server reads as missing. */
export async function getTranscript(guildId: string, transcriptId: string): Promise<TranscriptRecord | null> {
	if (!isValidObjectId(transcriptId)) return null;
	const row = await TicketTranscript.findOne({ _id: transcriptId, guildId }).lean<StoredTranscript>().exec();
	return row === null ? null : withId(row);
}

export async function deleteTranscript(guildId: string, transcriptId: string): Promise<boolean> {
	if (!isValidObjectId(transcriptId)) return false;
	return (await TicketTranscript.deleteOne({ _id: transcriptId, guildId }).exec()).deletedCount > 0;
}
