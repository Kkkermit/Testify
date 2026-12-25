import {
	type Attachment,
	AuditLogEvent,
	type Collection,
	type GuildTextBasedChannel,
	type Message,
	MessageReferenceType,
	type PartialMessage,
	type ReadonlyCollection,
	type Sticker,
	SnowflakeUtil,
} from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { personText } from "@lib/discord/people.util";
import { channelUrl, discordMoment, formatNumber, oneLine } from "@lib/format/format.util";
import { aboutPerson, line, listed, madeAt } from "@lib/moderation/auditParts.util";
import { type AuditEntry, type AuditLine } from "@lib/moderation/auditPost.util";

type Seen = Message | PartialMessage;

const FILE_NAME_LENGTH = 60;
const MOST_AUTHORS = 10;

function filesOf(attachments: Collection<string, Attachment>, stickers?: Collection<string, Sticker>): AuditLine[] {
	return [
		...listed(
			"Files",
			[...attachments.values()].map((file) => oneLine(file.name, FILE_NAME_LENGTH)),
		),
		...listed(
			"Stickers",
			[...(stickers?.values() ?? [])].map((sticker) => oneLine(sticker.name, FILE_NAME_LENGTH)),
		),
	];
}

/** A forward is empty itself, and carries the words and files of the message it passes on. */
export function contentsOf(message: Message): Required<Pick<AuditEntry, "lines" | "quotes">> {
	const said = message.messageSnapshots.first() ?? message;
	const label = said === message ? "What it said" : "What it forwarded";
	return {
		lines: filesOf(said.attachments, said.stickers),
		quotes: said.content === "" ? [] : [{ label, text: said.content }],
	};
}

function writer(message: Seen): string {
	return message.author === null
		? "Somebody I cannot name, as I had not seen this message"
		: personText(message.author);
}

function replyLine(message: Seen, guildId: string): AuditLine[] {
	const { reference } = message;
	if (reference?.messageId === undefined || reference.type === MessageReferenceType.Forward) return [];

	const to = message.mentions.repliedUser;
	const link = `[this message](${channelUrl(guildId, reference.channelId, reference.messageId)})`;
	return line("In reply to", to === null ? link : `${link} by ${personText(to)}`);
}

export function messageDeleted(message: Seen, guildId: string): AuditEntry {
	const { author } = message;
	const said = message.partial ? null : contentsOf(message);
	const poll = message.partial ? null : (message.poll?.question.text ?? null);

	return {
		event: "messageDelete",
		emoji: "🗑️",
		title: "Message deleted",
		tone: "deleted",
		lines: [
			...line("Written by", writer(message)),
			...line("In", `<#${message.channelId}>`),
			...line("Sent", madeAt(message.id)),
			...replyLine(message, guildId),
			...(said === null ? line("What it said", "Unknown, as I had not seen it") : []),
			...line("Poll", poll === null ? null : oneLine(poll, 300)),
			...(said?.lines ?? []),
		],
		quotes: said?.quotes ?? [],
		...(author === null ? {} : aboutPerson(author, "here")),
		ids: { ...(author === null ? {} : { User: author.id }), Message: message.id },
		jump: { label: "Go to the channel", url: channelUrl(guildId, message.channelId) },
		source: {
			actions: [AuditLogEvent.MessageDelete],
			targetId: author?.id ?? null,
			channelId: message.channelId,
		},
	};
}

/** Discord sends the same event when a link's preview loads, a message is pinned or a thread starts from it. */
function isAnEdit(before: Seen, after: Seen, now: number): boolean {
	if (!before.partial) return before.content !== after.content || before.attachments.size > after.attachments.size;
	return after.editedTimestamp !== null && now - after.editedTimestamp < MINUTE_MS;
}

export function messageEdited(before: Seen, after: Seen, guildId: string, now = Date.now()): AuditEntry | null {
	if (!isAnEdit(before, after, now)) return null;
	const { author } = after;
	const removed = before.partial ? undefined : before.attachments.filter((file) => !after.attachments.has(file.id));

	return {
		event: "messageUpdate",
		emoji: "✏️",
		title: "Message edited",
		tone: "updated",
		lines: [
			...line("Written by", writer(after)),
			...line("In", `<#${after.channelId}>`),
			...line("Sent", madeAt(after.id)),
			...(before.partial ? line("Before", "Unknown, as I had not seen it") : []),
			...(removed === undefined
				? []
				: listed(
						"Files taken off",
						[...removed.values()].map((file) => oneLine(file.name, FILE_NAME_LENGTH)),
					)),
		],
		quotes: [
			...(before.partial || before.content === after.content ? [] : [{ label: "Before", text: before.content }]),
			{ label: before.content === after.content ? "What it says" : "After", text: after.content ?? "" },
		],
		...(author === null ? {} : aboutPerson(author, "here")),
		ids: { ...(author === null ? {} : { User: author.id }), Message: after.id },
		jump: { label: "Go to the message", url: channelUrl(guildId, after.channelId, after.id) },
	};
}

export function messagesCleared(
	messages: ReadonlyCollection<string, Seen>,
	channel: GuildTextBasedChannel,
): AuditEntry {
	const authors = new Map<string, { name: string; count: number }>();
	let unseen = 0;
	for (const { author } of messages.values()) {
		if (author === null) unseen += 1;
		else authors.set(author.id, { name: personText(author), count: (authors.get(author.id)?.count ?? 0) + 1 });
	}
	const most = [...authors.values()].sort((a, b) => b.count - a.count);
	const others = most.slice(MOST_AUTHORS).reduce((sum, { count }) => sum + count, 0);
	const sent = [...messages.keys()].map((id) => SnowflakeUtil.timestampFrom(id));

	return {
		event: "messageDelete",
		emoji: "🧹",
		title: "Messages cleared",
		tone: "deleted",
		lines: [
			...line("In", `<#${channel.id}>`),
			...line("How many", formatNumber(messages.size)),
			...line(
				"Written by",
				[
					...most.slice(0, MOST_AUTHORS).map(({ name, count }) => `${name} × ${formatNumber(count)}`),
					...(others === 0 ? [] : [`${formatNumber(others)} by other people`]),
					...(unseen === 0 ? [] : [`${formatNumber(unseen)} I had not seen`]),
				].join(", ") || null,
			),
			...(sent.length === 0 ? [] : line("Oldest", discordMoment(Math.min(...sent)))),
			...(sent.length < 2 ? [] : line("Newest", discordMoment(Math.max(...sent)))),
		],
		writers: [...authors.keys()],
		ids: { Channel: channel.id },
		jump: { label: "Go to the channel", url: channelUrl(channel.guild.id, channel.id) },
		source: { actions: [AuditLogEvent.MessageBulkDelete], targetId: channel.id },
	};
}
