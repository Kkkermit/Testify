import {
	markdownPreview,
	safeHref,
	type TicketTranscript,
	type TranscriptEmbed,
	type TranscriptMessage,
} from "@testify/shared";
import { CornerDownRight, Paperclip, Sticker } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar } from "@/components/primitives";
import { DiscordMarkdown } from "@/features/tickets/components/DiscordMarkdown";
import { dateAndTime } from "@/lib/datetime";
import { formatUnit } from "@/lib/intl";
import { personName } from "@/lib/people";

/** Messages from one person this close together sit under one name, as Discord draws them. */
const GROUP_WITHIN_MS = 7 * 60 * 1000;

interface Group {
	authorId: string;
	messages: TranscriptMessage[];
}

/** Runs of one author's messages, broken by a reply, which Discord always draws with its own header. */
export function groupMessages(messages: readonly TranscriptMessage[]): Group[] {
	const groups: Group[] = [];
	for (const message of messages) {
		const last = groups.at(-1);
		const previous = last?.messages.at(-1);
		const joins =
			last !== undefined &&
			previous !== undefined &&
			last.authorId === message.authorId &&
			message.replyTo === null &&
			Date.parse(message.createdAt) - Date.parse(previous.createdAt) <= GROUP_WITHIN_MS;
		if (joins) last.messages.push(message);
		else groups.push({ authorId: message.authorId, messages: [message] });
	}
	return groups;
}

function fileSize(bytes: number): string {
	if (bytes < 1_000) return formatUnit(bytes, "byte", { display: "long" });
	if (bytes < 1_000_000) return formatUnit(bytes / 1_000, "kilobyte", { digits: 1 });
	return formatUnit(bytes / 1_000_000, "megabyte", { digits: 1 });
}

export function TranscriptMessages({ transcript }: { transcript: TicketTranscript }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<ol className="flex flex-col">
			{groupMessages(transcript.messages).map((group) => {
				const first = group.messages[0];
				if (first === undefined) return null;
				const person = transcript.people[group.authorId];
				const name = personName(person?.name ?? t("tickets.unknownUser"), t);
				return (
					<li key={first.id} className="flex gap-3 px-4 py-3">
						<Avatar name={name} url={person?.avatar ?? null} size={40} seed={group.authorId} />
						<div className="flex min-w-0 flex-1 flex-col gap-1">
							<Reply transcript={transcript} message={first} />
							<p className="flex flex-wrap items-baseline gap-x-2 text-sm">
								<span className="font-semibold wrap-anywhere">{name}</span>
								{person?.bot === true && (
									<span className="bg-primary/20 text-accent rounded-chip px-1 py-0.5 text-[0.625rem] font-semibold">
										{t("tickets.botTag")}
									</span>
								)}
								<time className="text-muted-foreground text-xs" dateTime={first.createdAt}>
									{dateAndTime(first.createdAt)}
								</time>
							</p>
							{group.messages.map((message) => (
								<MessageBody key={message.id} transcript={transcript} message={message} />
							))}
						</div>
					</li>
				);
			})}
		</ol>
	);
}

function Reply({
	transcript,
	message,
}: {
	transcript: TicketTranscript;
	message: TranscriptMessage;
}): React.JSX.Element | null {
	const { t } = useTranslation();
	if (message.replyTo === null) return null;

	const original = transcript.messages.find((other) => other.id === message.replyTo);
	return (
		<p className="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
			<CornerDownRight size={12} aria-hidden="true" className="shrink-0" />
			<span className="truncate">
				{original === undefined
					? t("tickets.replyGone")
					: t("tickets.replyTo", {
							name: personName(transcript.people[original.authorId]?.name ?? t("tickets.unknownUser"), t),
						})}
				{original !== undefined &&
					original.content !== "" &&
					` — ${markdownPreview(original.content, transcript).slice(0, 100)}`}
			</span>
		</p>
	);
}

function MessageBody({
	transcript,
	message,
}: {
	transcript: TicketTranscript;
	message: TranscriptMessage;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<div className="flex flex-col gap-1 text-sm break-words">
			{message.content !== "" && (
				<div>
					<DiscordMarkdown text={message.content} names={transcript} />
					{message.editedAt !== null && (
						<span className="text-muted-foreground ml-1 text-xs" title={dateAndTime(message.editedAt)}>
							{t("tickets.edited")}
						</span>
					)}
				</div>
			)}
			{message.attachments.map((file, index) => {
				const href = safeHref(file.url);
				return (
					<p key={index} className="flex min-w-0 items-center gap-2">
						<Paperclip size={14} aria-hidden="true" className="text-muted-foreground shrink-0" />
						{href === null ? (
							<span className="min-w-0 wrap-anywhere">{file.name}</span>
						) : (
							<a
								href={href}
								target="_blank"
								rel="noopener noreferrer nofollow"
								className="text-accent min-w-0 wrap-anywhere underline-offset-2 hover:underline"
							>
								{file.name}
							</a>
						)}
						<span className="text-muted-foreground shrink-0 text-xs">{fileSize(file.size)}</span>
					</p>
				);
			})}
			{message.stickers.map((sticker, index) => (
				<p key={index} className="text-muted-foreground flex items-center gap-2">
					<Sticker size={14} aria-hidden="true" />
					{sticker}
				</p>
			))}
			{message.embeds.map((embed, index) => (
				<Embed key={index} embed={embed} transcript={transcript} />
			))}
		</div>
	);
}

/** A bot's card, with the colour it chose for its edge, which is the bot's choice rather than a part of this design. */
function Embed({ embed, transcript }: { embed: TranscriptEmbed; transcript: TicketTranscript }): React.JSX.Element {
	const edge = embed.color === null ? undefined : { borderLeftColor: `#${embed.color.toString(16).padStart(6, "0")}` };

	return (
		<div
			className="border-border bg-background rounded-r-field flex max-w-xl flex-col gap-1 border-l-4 p-3"
			style={edge}
		>
			{embed.author !== null && <p className="text-muted-foreground text-xs">{embed.author}</p>}
			{embed.title !== null && <p className="font-semibold">{embed.title}</p>}
			{embed.description !== null && (
				<div>
					<DiscordMarkdown text={embed.description} names={transcript} />
				</div>
			)}
			{embed.fields.length > 0 && (
				<dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
					{embed.fields.map((field, index) => (
						<div key={index} className={field.inline ? "" : "sm:col-span-3"}>
							<dt className="font-semibold">
								<DiscordMarkdown text={field.name} names={transcript} />
							</dt>
							<dd>
								<DiscordMarkdown text={field.value} names={transcript} />
							</dd>
						</div>
					))}
				</dl>
			)}
			{embed.footer !== null && <p className="text-muted-foreground text-xs">{embed.footer}</p>}
		</div>
	);
}
