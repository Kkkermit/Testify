import {
	markdownPreview,
	safeHref,
	stickerUrl,
	type TicketTranscript,
	type TranscriptAttachment,
	type TranscriptButton,
	type TranscriptComponent,
	type TranscriptEmbed,
	type TranscriptMessage,
} from "@testify/shared";
import {
	ArrowRight,
	CornerDownRight,
	ExternalLink,
	FileText,
	MessagesSquare,
	Pin,
	Rocket,
	Sticker,
} from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { Avatar } from "@/components/primitives";
import { DiscordMarkdown } from "@/features/tickets/components/DiscordMarkdown";
import { Emoji, Picture, usePicture } from "@/features/tickets/components/TranscriptPictures";
import { cn } from "@/lib/cn";
import { hexFromInteger } from "@/lib/colour";
import { dateAndTime } from "@/lib/datetime";
import { formatUnit } from "@/lib/intl";
import { personName } from "@/lib/people";

/** Messages from one person this close together sit under one name, as Discord draws them. */
const GROUP_WITHIN_MS = 7 * 60 * 1000;

const PICTURE = /^image\/(png|jpeg|gif|webp)$/;

interface Group {
	authorId: string;
	messages: TranscriptMessage[];
}

/** Runs of one author's messages, broken where Discord draws a fresh header: a reply, a command or a notice. */
function groupMessages(messages: readonly TranscriptMessage[]): Group[] {
	const groups: Group[] = [];
	for (const message of messages) {
		const last = groups.at(-1);
		const previous = last?.messages.at(-1);
		const joins =
			last !== undefined &&
			previous?.kind === "default" &&
			message.kind === "default" &&
			last.authorId === message.authorId &&
			message.replyTo === null &&
			message.command === null &&
			Date.parse(message.createdAt) - Date.parse(previous.createdAt) <= GROUP_WITHIN_MS;
		if (joins) last.messages.push(message);
		else groups.push({ authorId: message.authorId, messages: [message] });
	}
	return groups;
}

/** Whether any file in the transcript is a link to Discord rather than a picture saved with it. */
export function hasLinkedFiles(transcript: TicketTranscript): boolean {
	return transcript.messages.some((message) =>
		message.attachments.some((file) => !PICTURE.test(file.contentType ?? "")),
	);
}

function fileSize(bytes: number): string {
	if (bytes < 1_000) return formatUnit(bytes, "byte", { display: "long" });
	if (bytes < 1_000_000) return formatUnit(bytes / 1_000, "kilobyte", { digits: 1 });
	return formatUnit(bytes / 1_000_000, "megabyte", { digits: 1 });
}

function useName(transcript: TicketTranscript, id: string | null): string {
	const { t } = useTranslation();
	const person = id === null ? undefined : transcript.people[id];
	return personName(person?.name ?? t("tickets.unknownUser"), t);
}

/** A name with its role colour as a mark beside it, since the colours a server picks are not chosen to be read. */
function Name({ transcript, id }: { transcript: TicketTranscript; id: string }): React.JSX.Element {
	const name = useName(transcript, id);
	const color = transcript.people[id]?.color ?? 0;
	return (
		<span className="inline-flex items-center gap-1 font-semibold wrap-anywhere">
			{color !== 0 && (
				<span
					aria-hidden="true"
					className="size-2 shrink-0 rounded-full"
					style={{ backgroundColor: hexFromInteger(color) }}
				/>
			)}
			{name}
		</span>
	);
}

function PersonAvatar({
	transcript,
	id,
	size,
}: {
	transcript: TicketTranscript;
	id: string;
	size: number;
}): React.JSX.Element {
	const name = useName(transcript, id);
	const url = usePicture(transcript.people[id]?.avatar ?? null);
	return <Avatar name={name} url={url} size={size} seed={id} />;
}

export function TranscriptMessages({ transcript }: { transcript: TicketTranscript }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<ol className="flex flex-col">
			{groupMessages(transcript.messages).map((group) => {
				const first = group.messages[0];
				if (first === undefined) return null;
				if (first.kind !== "default") return <Notice key={first.id} transcript={transcript} message={first} />;
				const person = transcript.people[group.authorId];
				return (
					<li
						key={first.id}
						className={cn(
							"flex flex-col gap-1 px-4 py-3",
							group.messages.some((message) => message.mentionsEveryone) && "bg-warning/10",
						)}
					>
						<Context transcript={transcript} message={first} />
						<div className="flex gap-3">
							<PersonAvatar transcript={transcript} id={group.authorId} size={40} />
							<div className="flex min-w-0 flex-1 flex-col gap-1">
								<p className="flex flex-wrap items-baseline gap-x-2 text-sm">
									<Name transcript={transcript} id={group.authorId} />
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
						</div>
					</li>
				);
			})}
		</ol>
	);
}

const NOTICES = {
	pin: { icon: Pin, key: "tickets.systemPin" },
	join: { icon: ArrowRight, key: "tickets.systemJoin" },
	boost: { icon: Rocket, key: "tickets.systemBoost" },
	thread: { icon: MessagesSquare, key: "tickets.systemThread" },
} as const;

/** Discord's own notices, a line each: a pin, a join, a boost, a thread. */
function Notice({
	transcript,
	message,
}: {
	transcript: TicketTranscript;
	message: TranscriptMessage;
}): React.JSX.Element {
	const name = useName(transcript, message.authorId);
	const { icon: Icon, key } = NOTICES[message.kind === "default" ? "pin" : message.kind];
	return (
		<li className="text-muted-foreground flex items-start gap-3 px-4 py-2 text-sm">
			<span className="flex w-10 shrink-0 justify-center pt-0.5">
				<Icon size={16} aria-hidden="true" />
			</span>
			<p className="min-w-0 flex-1 wrap-anywhere">
				<Trans
					i18nKey={key}
					values={{ name, thread: message.content }}
					components={{ who: <span className="text-foreground font-semibold" />, thread: <strong /> }}
				/>{" "}
				<time className="text-xs" dateTime={message.createdAt}>
					{dateAndTime(message.createdAt)}
				</time>
			</p>
		</li>
	);
}

/** The line above a message: who ran the command it answers, or what it replies to. */
function Context({
	transcript,
	message,
}: {
	transcript: TicketTranscript;
	message: TranscriptMessage;
}): React.JSX.Element | null {
	const { t } = useTranslation();
	const ranBy = useName(transcript, message.command?.userId ?? null);
	const repliedTo = useName(transcript, message.reply?.authorId ?? null);

	if (message.command !== null) {
		return (
			<p className="text-muted-foreground flex min-w-0 items-center gap-1 pl-13 text-xs">
				<PersonAvatar transcript={transcript} id={message.command.userId} size={16} />
				<span className="truncate">
					<Trans
						i18nKey={message.command.name === "" ? "tickets.usedACommand" : "tickets.usedCommand"}
						values={{ name: ranBy, command: `/${message.command.name}` }}
						components={{
							who: <span className="text-foreground font-semibold" />,
							command: <span className="text-accent" />,
						}}
					/>
				</span>
			</p>
		);
	}
	if (message.replyTo === null) return null;
	if (message.reply === null) {
		return (
			<p className="text-muted-foreground flex items-center gap-1 pl-13 text-xs">
				<CornerDownRight size={12} aria-hidden="true" className="shrink-0" />
				{t("tickets.replyGone")}
			</p>
		);
	}
	const unnamed = {
		user: t("tickets.unknownUser"),
		role: t("tickets.unknownRole"),
		channel: t("tickets.unknownChannel"),
	};
	const preview = markdownPreview(message.reply.content, transcript, unnamed).slice(0, 100);
	return (
		<p className="text-muted-foreground flex min-w-0 items-center gap-1 pl-13 text-xs">
			<CornerDownRight size={12} aria-hidden="true" className="shrink-0" />
			{message.reply.authorId !== null && (
				<PersonAvatar transcript={transcript} id={message.reply.authorId} size={16} />
			)}
			<span className="truncate">
				{t("tickets.replyTo", { name: repliedTo })}
				{preview !== "" && ` — ${preview}`}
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
				<div className="whitespace-pre-wrap">
					<DiscordMarkdown text={message.content} names={transcript} jumbo />
					{message.editedAt !== null && (
						<span className="text-muted-foreground ml-1 text-xs" title={dateAndTime(message.editedAt)}>
							{t("tickets.edited")}
						</span>
					)}
				</div>
			)}
			{message.attachments.map((file, index) => (
				<Attachment key={index} file={file} />
			))}
			{message.stickers.map((sticker) => (
				<StickerPicture key={sticker.id} sticker={sticker} />
			))}
			{message.embeds.map((embed, index) => (
				<Embed key={index} embed={embed} transcript={transcript} />
			))}
			{message.components.map((component, index) => (
				<Component key={index} component={component} transcript={transcript} />
			))}
			{message.reactions.length > 0 && (
				<ul className="flex flex-wrap gap-1">
					{message.reactions.map((reaction, index) => (
						<li
							key={index}
							className="bg-muted text-muted-foreground rounded-field flex items-center gap-1 px-2 py-0.5 text-xs font-semibold"
						>
							<Emoji emoji={reaction.emoji} size={16} />
							{reaction.count}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function Attachment({ file }: { file: TranscriptAttachment }): React.JSX.Element {
	const picture = PICTURE.test(file.contentType ?? "") ? file.url : null;
	const source = usePicture(picture);
	const href = safeHref(file.url);

	if (source !== null) {
		const width = Math.min(400, file.width ?? 400);
		const height =
			file.width !== null && file.height !== null && file.width > 0
				? Math.round((width * file.height) / file.width)
				: undefined;
		return (
			<Picture
				url={picture}
				alt={file.description ?? file.name}
				width={width}
				height={height}
				spoiler={file.spoiler}
				className="rounded-field h-auto max-h-80 w-auto max-w-full self-start object-contain"
			/>
		);
	}
	return (
		<p className="flex min-w-0 items-center gap-2">
			<FileText size={14} aria-hidden="true" className="text-muted-foreground shrink-0" />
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
}

function StickerPicture({ sticker }: { sticker: TranscriptMessage["stickers"][number] }): React.JSX.Element {
	const url = stickerUrl(sticker);
	const source = usePicture(url);
	if (source !== null)
		return <Picture url={url} alt={sticker.name} width={160} height={160} className="size-40 self-start" />;
	return (
		<p className="text-muted-foreground flex items-center gap-2">
			<Sticker size={14} aria-hidden="true" />
			{sticker.name}
		</p>
	);
}

/** A bot's card, with the colour it chose for its edge, which is the bot's choice rather than a part of this design. */
function Embed({ embed, transcript }: { embed: TranscriptEmbed; transcript: TicketTranscript }): React.JSX.Element {
	const { t } = useTranslation();
	const edge = embed.color === null ? undefined : { borderLeftColor: hexFromInteger(embed.color) };
	const titleHref = embed.url === null ? null : safeHref(embed.url);
	const footer = [embed.footer?.text ?? null, embed.timestamp === null ? null : dateAndTime(embed.timestamp)].filter(
		(bit): bit is string => bit !== null && bit !== "",
	);

	return (
		<div
			className="border-border bg-background rounded-r-field flex max-w-xl flex-col gap-2 border-l-4 p-3"
			style={edge}
		>
			<div className="flex gap-3">
				<div className="flex min-w-0 flex-1 flex-col gap-1">
					{embed.author !== null && (
						<p className="flex items-center gap-2 text-xs font-semibold">
							<Picture url={embed.author.icon} alt="" width={20} height={20} className="size-5 rounded-full" />
							{embed.author.name}
						</p>
					)}
					{embed.title !== null &&
						(titleHref === null ? (
							<p className="font-semibold">{embed.title}</p>
						) : (
							<a
								href={titleHref}
								target="_blank"
								rel="noopener noreferrer nofollow"
								className="text-accent font-semibold underline-offset-2 hover:underline"
							>
								{embed.title}
							</a>
						))}
					{embed.description !== null && (
						<div className="whitespace-pre-wrap">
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
									<dd className="whitespace-pre-wrap">
										<DiscordMarkdown text={field.value} names={transcript} />
									</dd>
								</div>
							))}
						</dl>
					)}
				</div>
				{embed.thumbnail !== null && (
					<Picture
						url={embed.thumbnail.url}
						alt=""
						width={80}
						height={80}
						className="rounded-field size-20 object-contain"
					/>
				)}
			</div>
			{embed.image !== null && (
				<Picture
					url={embed.image.url}
					alt={t("tickets.undescribedPicture")}
					width={embed.image.width ?? undefined}
					height={embed.image.height ?? undefined}
					className="rounded-field h-auto max-h-80 w-auto max-w-full self-start object-contain"
				/>
			)}
			{footer.length > 0 && (
				<p className="text-muted-foreground flex items-center gap-2 text-xs">
					<Picture url={embed.footer?.icon ?? null} alt="" width={16} height={16} className="size-4 rounded-full" />
					{footer.join(" • ")}
				</p>
			)}
		</div>
	);
}

const BUTTON_TONES: Record<TranscriptButton["style"], string> = {
	primary: "bg-primary text-primary-foreground",
	secondary: "bg-muted text-foreground",
	success: "border border-success text-success",
	danger: "bg-destructive text-white",
	link: "bg-muted text-foreground",
	premium: "bg-muted text-foreground",
};

/** A button as it looked; nothing here presses it, so only a link button leads anywhere. */
function Button({ button }: { button: TranscriptButton }): React.JSX.Element {
	const href = button.url === null ? null : safeHref(button.url);
	const className = cn(
		"rounded-field inline-flex min-h-8 items-center gap-2 px-3 text-xs font-medium",
		BUTTON_TONES[button.style],
		button.disabled && "opacity-60",
	);
	const inner = (
		<>
			{button.emoji !== null && <Emoji emoji={button.emoji} size={16} />}
			{button.label !== null && <span>{button.label}</span>}
			{href !== null && <ExternalLink size={12} aria-hidden="true" />}
		</>
	);
	if (href === null) return <span className={className}>{inner}</span>;
	return (
		<a href={href} target="_blank" rel="noopener noreferrer nofollow" className={cn(className, "hover:underline")}>
			{inner}
		</a>
	);
}

function Component({
	component,
	transcript,
}: {
	component: TranscriptComponent;
	transcript: TicketTranscript;
}): React.JSX.Element {
	const { t } = useTranslation();

	switch (component.type) {
		case "row":
			return (
				<div className="flex flex-wrap gap-2">
					{component.items.map((item, index) =>
						item.type === "button" ? (
							<Button key={index} button={item} />
						) : (
							<span
								key={index}
								className="border-border text-muted-foreground rounded-field inline-flex min-h-8 w-full max-w-sm items-center border px-3 text-xs"
							>
								{item.placeholder ?? t("tickets.selectPlaceholder")}
							</span>
						),
					)}
				</div>
			);
		case "text":
			return (
				<div className="whitespace-pre-wrap">
					<DiscordMarkdown text={component.content} names={transcript} />
				</div>
			);
		case "separator":
			return (
				<hr
					className={cn(component.large ? "my-3" : "my-1", component.divider ? "border-border" : "border-transparent")}
				/>
			);
		case "section":
			return (
				<div className="flex items-start justify-between gap-3">
					<div className="flex min-w-0 flex-col gap-1">
						{component.texts.map((text, index) => (
							<div key={index} className="whitespace-pre-wrap">
								<DiscordMarkdown text={text} names={transcript} />
							</div>
						))}
					</div>
					{component.accessory?.type === "button" && <Button button={component.accessory} />}
					{component.accessory?.type === "thumbnail" && (
						<Picture
							url={component.accessory.image.url}
							alt={component.accessory.image.description ?? t("tickets.undescribedPicture")}
							width={80}
							height={80}
							spoiler={component.accessory.image.spoiler}
							className="rounded-field size-20 object-cover"
						/>
					)}
				</div>
			);
		case "gallery":
			return (
				<div className="grid max-w-xl grid-cols-2 gap-1 sm:grid-cols-3">
					{component.items.map((item, index) => (
						<Picture
							key={index}
							url={item.url}
							alt={item.description ?? t("tickets.undescribedPicture")}
							spoiler={item.spoiler}
							className="rounded-field aspect-square w-full object-cover"
						/>
					))}
				</div>
			);
		case "file":
			return (
				<p className="flex items-center gap-2">
					<FileText size={14} aria-hidden="true" className="text-muted-foreground shrink-0" />
					<span className="wrap-anywhere">{component.name}</span>
				</p>
			);
		case "container":
			return (
				<div
					className={cn(
						"border-border bg-background rounded-field flex max-w-xl flex-col gap-2 border p-3",
						component.accent !== null && "border-l-4",
					)}
					style={component.accent === null ? undefined : { borderLeftColor: hexFromInteger(component.accent) }}
				>
					{component.children.map((child, index) => (
						<Component key={index} component={child} transcript={transcript} />
					))}
				</div>
			);
	}
}
