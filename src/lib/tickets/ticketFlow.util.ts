import {
	AttachmentBuilder,
	DiscordAPIError,
	ButtonStyle,
	ChannelType,
	type Guild,
	type OverwriteResolvable,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	type TextChannel,
	type User,
} from "discord.js";
import { TICKET } from "@config/constants";
import { type BotLanguage } from "@config/languages";
import { strings } from "@config/strings";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { type TicketRecord, type TicketSetupRecord } from "@database/models/tickets.schema";
import {
	addTicketMember,
	claimTicket,
	createTicket,
	deleteTicket,
	findOpenTicket,
	newTranscriptId,
	recordTranscript,
	removeTicketMember,
	setTicketLocked,
} from "@database/repositories/ticketRepository";
import { dashboardLink } from "@lib/bot/dashboard.util";
import { createChannelIn, requirePostable } from "@lib/discord/channels.util";
import { button, linkButton, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { personById, personText } from "@lib/discord/people.util";
import { TICKET_ID } from "@lib/tickets/tickets.constants";
import { captureTranscript, transcriptFileName } from "@lib/tickets/transcript.util";
import { transcriptHtml } from "@lib/tickets/transcriptHtml.util";
import { savePictures } from "@lib/tickets/transcriptImages.util";
import { type TranscriptImages } from "@testify/shared";

/** A ticket from opening to closing: its channel, its permissions, its record and its transcript. */

function ticketControls() {
	return row(
		button({
			id: customId(TICKET_ID, "close"),
			label: strings.ticket.closeLabel,
			emoji: strings.ticket.closeEmoji,
			style: ButtonStyle.Danger,
		}),
		button({
			id: customId(TICKET_ID, "lock"),
			label: strings.ticket.lockLabel,
			emoji: strings.ticket.lockEmoji,
			style: ButtonStyle.Secondary,
		}),
		button({
			id: customId(TICKET_ID, "unlock"),
			label: strings.ticket.unlockLabel,
			emoji: strings.ticket.unlockEmoji,
			style: ButtonStyle.Secondary,
		}),
		button({
			id: customId(TICKET_ID, "claim"),
			label: strings.ticket.claimLabel,
			emoji: strings.ticket.claimEmoji,
			style: ButtonStyle.Success,
		}),
		button({
			id: customId(TICKET_ID, "members"),
			label: strings.ticket.manageLabel,
			emoji: strings.ticket.manageEmoji,
			style: ButtonStyle.Primary,
		}),
	);
}

/** Tickets being opened, keyed `guildId:userId`, so a double press cannot make two channels for one person. */
const opening = new Set<string>();

/** One open ticket per person, in a private channel only they and the handler role can see. */
export async function openTicket(guild: Guild, setup: TicketSetupRecord, owner: User): Promise<TextChannel> {
	const key = `${guild.id}:${owner.id}`;
	if (opening.has(key)) throw new UserFacingError(strings.ticket.alreadyExists);

	opening.add(key);
	try {
		return await openTicketChannel(guild, setup, owner);
	} finally {
		opening.delete(key);
	}
}

const TALK_IN_TICKET = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.AttachFiles,
];

async function createTicketChannel(guild: Guild, setup: TicketSetupRecord, owner: User): Promise<TextChannel> {
	const permissionOverwrites: OverwriteResolvable[] = [
		{ id: setup.everyoneRoleId, deny: [PermissionFlagsBits.ViewChannel] },
		{ id: guild.client.user.id, allow: TALK_IN_TICKET },
		{ id: owner.id, allow: TALK_IN_TICKET },
		{
			id: setup.handlerRoleId,
			allow: [
				PermissionFlagsBits.ViewChannel,
				PermissionFlagsBits.SendMessages,
				PermissionFlagsBits.ReadMessageHistory,
				PermissionFlagsBits.ManageMessages,
			],
		},
	];
	try {
		return await createChannelIn(guild, setup.categoryId, {
			name: `${TICKET.namePrefix}${owner.username}`.slice(0, 100),
			type: ChannelType.GuildText,
			permissionOverwrites,
		});
	} catch (error) {
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.MissingPermissions) {
			throw new UserFacingError(strings.ticket.cannotCreate);
		}
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.MaximumNumberOfGuildChannelsReached) {
			throw new UserFacingError(strings.ticket.noRoom);
		}
		throw error;
	}
}

async function openTicketChannel(guild: Guild, setup: TicketSetupRecord, owner: User): Promise<TextChannel> {
	const open = await findOpenTicket(guild.id, owner.id);
	if (open !== null) {
		// One the bot cannot see has no Close button and never will, so it holds nobody back from a new one.
		if (guild.channels.cache.get(open.channelId)?.viewable) throw new UserFacingError(strings.ticket.alreadyExists);
		await deleteTicket(open.channelId);
	}
	if (!guild.roles.cache.has(setup.handlerRoleId)) throw new UserFacingError(strings.ticket.staffRoleGone);

	const channel = await createTicketChannel(guild, setup, owner);

	try {
		await createTicket({ guildId: guild.id, ownerId: owner.id, channelId: channel.id });
		await channel.send({
			content: `${owner.toString()} <@&${setup.handlerRoleId}>`,
			allowedMentions: { users: [owner.id], roles: [setup.handlerRoleId] },
			embeds: [
				embed({
					category: "tickets",
					title: strings.ticket.welcomeTitle,
					description: strings.ticket.welcomeDescription,
				}),
			],
			components: [ticketControls()],
		});
	} catch (error) {
		// Without its record or its buttons nothing could ever close it, and it would hold back the next one.
		await Promise.allSettled([deleteTicket(channel.id), channel.delete("The ticket could not be opened")]);
		throw error;
	}
	return channel;
}

/** Locking takes the owner's voice away; the handlers can still write. */
export async function lockTicket(channel: TextChannel, ticket: TicketRecord, locking: boolean): Promise<void> {
	if (ticket.isLocked === locking) {
		throw new UserFacingError(locking ? strings.ticket.alreadyLocked : strings.ticket.alreadyUnlocked);
	}

	await channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: !locking });
	await setTicketLocked(channel.id, locking);
}

export async function claimTicketFor(ticket: TicketRecord, moderatorId: string): Promise<void> {
	if (!(await claimTicket(ticket.channelId, moderatorId))) {
		// Read before the claim, so a handler who won the race a moment ago is not named yet.
		throw new UserFacingError(
			ticket.claimedById === null
				? "Somebody else has just claimed this ticket."
				: `${strings.ticket.alreadyClaimed} <@${ticket.claimedById}>.`,
		);
	}
}

/** Who may be added to a ticket: a person in the server, not a bot, and not whoever opened it. */
export function canJoinTicket(
	ticket: TicketRecord,
	picked: { id: string; bot: boolean } | undefined,
	inServer: boolean,
): boolean {
	return picked !== undefined && !picked.bot && picked.id !== ticket.ownerId && inServer;
}

export async function toggleTicketMember(
	channel: TextChannel,
	ticket: TicketRecord,
	userId: string,
): Promise<"added" | "removed"> {
	if (ticket.memberIds.includes(userId)) {
		await channel.permissionOverwrites.delete(userId);
		await removeTicketMember(channel.id, userId);
		return "removed";
	}

	await channel.permissionOverwrites.edit(userId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
	await addTicketMember(channel.id, userId);
	return "added";
}

/** A transcript channel that has gone does not keep a ticket open, so that one passes. */
export async function requireTranscriptPostable(
	client: TestifyClient,
	setup: TicketSetupRecord,
	language: BotLanguage = "en",
): Promise<void> {
	const destination = await client.channels.fetch(setup.transcriptChannelId).catch(() => null);
	if (destination?.isTextBased() !== true || destination.isDMBased()) return;
	requirePostable(destination, language, [PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles]);
}

/**
 * Posts the transcript file to the transcript channel and lists it for the dashboard. Returns without filing anything
 * when it cannot post there: the words live only in the post.
 */
async function fileTranscript(
	client: TestifyClient,
	setup: TicketSetupRecord,
	ticket: TicketRecord,
	channel: TextChannel,
	closedBy: User,
): Promise<void> {
	const destination = await client.channels.fetch(setup.transcriptChannelId).catch(() => null);
	if (destination?.isTextBased() !== true || !destination.isSendable() || destination.isDMBased()) {
		client.logger.warn(
			{ guildId: channel.guild.id, channelId: setup.transcriptChannelId },
			"[TICKETS] A ticket was closed with no transcript, because the bot could not post in the transcript channel. Check it is still there, or pick another with /ticket setup.",
		);
		return;
	}

	const closedAt = new Date();
	const transcript = await captureTranscript(channel, ticket, closedBy, closedAt);
	const images = await savePictures(transcript);
	const id = newTranscriptId();
	const online = dashboardLink(client.env, `/guilds/${channel.guild.id}/tickets/transcripts/${id}`);
	const nameOf = (userId: string): string => transcript.people[userId]?.name ?? userId;

	const send = (pictures: TranscriptImages) =>
		destination.send({
			embeds: [
				embed({
					category: "tickets",
					title: `Ticket ${ticket.ticketId} closed`,
					fields: [
						{ name: strings.ticket.transcriptMember, value: personById(client, ticket.ownerId), inline: true },
						{
							name: strings.ticket.transcriptClaimed,
							value: ticket.claimedById !== null ? personById(client, ticket.claimedById) : "Nobody",
							inline: true,
						},
						{ name: strings.ticket.transcriptModerator, value: personText(closedBy), inline: true },
					],
				}),
			],
			files: [
				new AttachmentBuilder(Buffer.from(transcriptHtml(transcript, pictures)), {
					name: transcriptFileName(ticket.ticketId),
				}),
			],
			components: online === null ? [] : [row(linkButton(strings.ticket.transcriptOnline, online))],
			allowedMentions: { parse: [] },
		});
	// A server whose upload limit is below the file's size still gets the words, with the pictures left as links.
	const post = await send(images).catch(async (error: unknown) => {
		const tooLarge = error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.RequestEntityTooLarge;
		if (tooLarge && Object.keys(images).length > 0) return send({});
		throw error;
	});

	await recordTranscript(id, {
		guildId: channel.guild.id,
		ticketId: ticket.ticketId,
		ownerId: ticket.ownerId,
		ownerName: nameOf(ticket.ownerId),
		claimedById: ticket.claimedById,
		claimedByName: ticket.claimedById === null ? null : nameOf(ticket.claimedById),
		closedById: closedBy.id,
		closedByName: nameOf(closedBy.id),
		channelId: destination.id,
		messageId: post.id,
		messageCount: transcript.messages.length,
		closedAt,
	});
}

/** Ticket channels being closed, so a second press of Close or a close from the dashboard cannot file it twice. */
const closing = new Set<string>();

export function ticketClosing(channelId: string): boolean {
	return closing.has(channelId);
}

/** Files the transcript, forgets the ticket, and deletes its channel after a pause so the closing note can be read. */
export async function closeTicket(
	client: TestifyClient,
	setup: TicketSetupRecord,
	ticket: TicketRecord,
	channel: TextChannel,
	closedBy: User,
): Promise<void> {
	if (closing.has(channel.id)) throw new UserFacingError(strings.ticket.alreadyClosing);
	closing.add(channel.id);
	try {
		await fileTranscript(client, setup, ticket, channel, closedBy);
		await deleteTicket(channel.id);
	} finally {
		closing.delete(channel.id);
	}

	client.timers.after(`ticket:${channel.id}`, TICKET.closeDelayMs, async () => {
		await channel.delete(`Ticket closed by ${closedBy.username}`).catch((error: unknown) => {
			if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownChannel) return;
			client.logger.warn(
				{ err: toError(error), guildId: channel.guild.id, channelId: channel.id },
				"[TICKETS] A closed ticket's channel could not be deleted. Give the bot Manage Channels, and delete the channel by hand.",
			);
		});
	});
}
