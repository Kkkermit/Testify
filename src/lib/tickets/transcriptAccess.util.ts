import { type Client, type Guild, type GuildMember, PermissionFlagsBits } from "discord.js";
import {
	deleteTranscript,
	getTranscript,
	listTranscripts,
	type TranscriptRecord,
} from "@database/repositories/ticketRepository";
import { readerSees } from "@lib/discord/channels.util";
import { readPostedTranscript, type TranscriptRead } from "@lib/tickets/transcript.util";
import { type TranscriptList, type TranscriptSummary } from "@testify/shared";

/**
 * Who may read and delete a closed ticket's transcript on the dashboard: whoever could read its post in Discord.
 * A reader is the member signed in; none is a bot owner, who sees every server's.
 */

/** Discord shows the post to whoever can see the channel it went to, so the dashboard does too. */
export function mayReadTranscript(guild: Guild, record: TranscriptRecord, reader: GuildMember | undefined): boolean {
	if (reader === undefined) return true;
	const channel = guild.channels.cache.get(record.channelId);
	return channel !== undefined && readerSees(channel, reader);
}

/** Deleting somebody else's post in Discord asks Manage Messages in its channel, and so does deleting it here. */
export function mayDeleteTranscript(guild: Guild, record: TranscriptRecord, reader: GuildMember | undefined): boolean {
	if (reader === undefined) return true;
	const channel = guild.channels.cache.get(record.channelId);
	return (
		channel !== undefined &&
		readerSees(channel, reader) &&
		channel.permissionsFor(reader).has(PermissionFlagsBits.ManageMessages)
	);
}

function summaryOf(guild: Guild, record: TranscriptRecord): TranscriptSummary {
	return {
		id: record.id,
		ticketId: record.ticketId,
		ownerId: record.ownerId,
		ownerName: record.ownerName,
		claimedByName: record.claimedByName,
		closedByName: record.closedByName,
		closedAt: record.closedAt.toISOString(),
		messageCount: record.messageCount,
		channelId: record.channelId,
		channelName: guild.channels.cache.get(record.channelId)?.name ?? null,
	};
}

/** The closed tickets a reader could find in Discord, and how many more went to channels they cannot see. */
export async function readTranscriptList(guild: Guild, reader: GuildMember | undefined): Promise<TranscriptList> {
	const records = await listTranscripts(guild.id);
	const readable = records.filter((record) => mayReadTranscript(guild, record, reader));
	return { transcripts: readable.map((record) => summaryOf(guild, record)), hidden: records.length - readable.length };
}

export type TranscriptLookup =
	| { status: "missing" }
	| { status: "read"; record: TranscriptRecord; summary: TranscriptSummary; read: TranscriptRead; canDelete: boolean };

/** One that is not this server's and one the reader cannot see both read as missing, so neither says it exists. */
export async function lookUpTranscript(
	client: Client,
	guild: Guild,
	transcriptId: string,
	reader: GuildMember | undefined,
): Promise<TranscriptLookup> {
	const record = await getTranscript(guild.id, transcriptId);
	if (record === null || !mayReadTranscript(guild, record, reader)) return { status: "missing" };

	return {
		status: "read",
		record,
		summary: summaryOf(guild, record),
		read: await readPostedTranscript(client, record),
		canDelete: mayDeleteTranscript(guild, record, reader),
	};
}

export type TranscriptDeletion = "deleted" | "missing" | "refused";

/** Takes the post down in Discord, where the words are, and then the record that listed it. */
export async function deleteTranscriptFor(
	client: Client,
	guild: Guild,
	transcriptId: string,
	reader: GuildMember | undefined,
): Promise<TranscriptDeletion> {
	const record = await getTranscript(guild.id, transcriptId);
	if (record === null || !mayReadTranscript(guild, record, reader)) return "missing";
	if (!mayDeleteTranscript(guild, record, reader)) return "refused";

	const channel = guild.channels.cache.get(record.channelId);
	if (channel?.isTextBased() === true) {
		const post = await channel.messages.fetch(record.messageId).catch(() => null);
		if (post !== null && post.author.id === client.user?.id) await post.delete();
	}
	await deleteTranscript(guild.id, transcriptId);
	return "deleted";
}
