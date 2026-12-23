import { DIRECT_MESSAGE_LIMITS, type DirectMessageEntry, type DirectMessagePage } from "@testify/shared";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { FIELD, LABEL, Refusal, Warning } from "@/components/form";
import { Avatar, Button, Card, DividedList, Pager, Skeleton } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { isWebLink } from "@/features/owner/audit.utils";
import { useDirectMessages, useReplyToDirectMessage } from "@/features/owner/useAudit";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { cn } from "@/lib/cn";
import { dateAndTime } from "@/lib/datetime";
import { cursorAt, type CursorTrail, FIRST_CURSOR_PAGE, trailPages, turnTo } from "@/lib/paging";
import { currentData } from "@/lib/queries";

const LINK = cn(INLINE_TARGET, "hover:text-accent text-left hover:underline");

/** Mod mail never reaches this list: a message in an open conversation is for that server's staff and is not kept. */
export function DirectMessages(): React.JSX.Element {
	const { t } = useTranslation();
	const [from, setFrom] = useState<{ id: string; name: string } | null>(null);
	const trailKey = from?.id ?? "";
	const [kept, setKept] = useState<{ key: string; trail: CursorTrail }>({ key: trailKey, trail: FIRST_CURSOR_PAGE });
	const trail = kept.key === trailKey ? kept.trail : FIRST_CURSOR_PAGE;
	const messages = useDirectMessages(from?.id ?? null, cursorAt(trail));
	const answer = currentData(messages);

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col gap-1">
				<p className="text-muted-foreground text-sm">
					{t("owner.audit.messagesHint", { days: DIRECT_MESSAGE_LIMITS.keepDays })}
				</p>
				<p className="text-muted-foreground text-sm">{t("owner.audit.modmailNote")}</p>
			</div>
			{messages.data?.recording === false && <Warning>{t("owner.audit.recordingOff")}</Warning>}

			{from !== null && (
				<ul className="flex flex-wrap gap-2" aria-label={t("owner.audit.narrowedBy")}>
					<li className="border-border rounded-chip flex items-center gap-1 border py-0.5 pr-1 pl-2 text-sm">
						<span className="min-w-0 wrap-anywhere">{t("owner.audit.onlyFrom", { name: from.name })}</span>
						<Button
							variant="ghost"
							className="size-7 p-0"
							aria-label={t("owner.audit.clear", { what: from.name })}
							onClick={() => {
								setFrom(null);
							}}
						>
							<X size={14} aria-hidden="true" />
						</Button>
					</li>
				</ul>
			)}

			{messages.isError && answer === undefined ? (
				<ErrorState as="h2" error={messages.error} onRetry={() => void messages.refetch()} />
			) : answer === undefined ? (
				<Skeleton className="h-96 w-full" />
			) : (
				<MessageList page={answer} older={trail.at > 0} onFrom={setFrom} />
			)}
			<Pager
				{...trailPages(trail, answer)}
				label={t("owner.audit.messagesPages")}
				onChange={(page) => {
					setKept({ key: trailKey, trail: turnTo(trail, page, answer) });
				}}
			/>
		</div>
	);
}

function MessageList({
	page,
	older,
	onFrom,
}: {
	page: DirectMessagePage;
	older: boolean;
	onFrom: (from: { id: string; name: string }) => void;
}): React.JSX.Element {
	const { t } = useTranslation();

	if (page.messages.length === 0) {
		return (
			<Card>
				<p className="text-muted-foreground text-sm">{t(older ? "owner.audit.noOlder" : "owner.audit.noMessages")}</p>
			</Card>
		);
	}

	return (
		<DividedList aria-label={t("owner.audit.viewMessages")} className="bg-card">
			{page.messages.map((message) => (
				<MessageItem key={message.id} message={message} onFrom={onFrom} />
			))}
		</DividedList>
	);
}

function MessageItem({
	message,
	onFrom,
}: {
	message: DirectMessageEntry;
	onFrom: (from: { id: string; name: string }) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const name = message.author.tag ?? message.author.id;
	const [replying, setReplying] = useState(false);
	const box = useFocusAcross(replying);

	return (
		<li ref={box} className="flex items-start gap-3 px-4 py-3">
			<Avatar name={name} url={message.author.avatarUrl} size={32} seed={message.author.id} />
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
					<span className="font-medium wrap-anywhere">{name}</span>
					<span className="text-muted-foreground font-mono text-xs">{message.author.id}</span>
				</p>
				<p className="text-muted-foreground text-xs tabular-nums">
					<time dateTime={message.at}>{dateAndTime(message.at)}</time>
				</p>
				{message.content !== "" && <p className="text-sm whitespace-pre-wrap wrap-anywhere">{message.content}</p>}
				{message.attachmentUrls.length > 0 && (
					<ul className="flex flex-wrap gap-x-3 text-sm">
						{message.attachmentUrls.map((url, index) => (
							<li key={url}>
								{isWebLink(url) ? (
									<a
										href={url}
										target="_blank"
										rel="noreferrer noopener"
										className={cn(LINK, "underline underline-offset-2")}
									>
										{t("owner.audit.attachment", { number: index + 1 })}
									</a>
								) : (
									<span className="text-muted-foreground">{t("owner.audit.attachment", { number: index + 1 })}</span>
								)}
							</li>
						))}
					</ul>
				)}
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
					<button
						type="button"
						className={LINK}
						aria-expanded={replying}
						onClick={() => {
							setReplying((open) => !open);
						}}
					>
						{t("owner.audit.reply")}
					</button>
					<button
						type="button"
						className={LINK}
						aria-label={t("owner.audit.onlyFromLabel", { name })}
						onClick={() => {
							onFrom({ id: message.author.id, name });
						}}
					>
						{t("owner.audit.onlyFromThem")}
					</button>
					<Link to={`/owner?tab=blacklist&block=${message.author.id}`} className={LINK}>
						{t("owner.audit.blacklist")}
					</Link>
				</div>
				{replying && (
					<ReplyForm
						message={message}
						name={name}
						onDone={() => {
							setReplying(false);
						}}
					/>
				)}
			</div>
		</li>
	);
}

function ReplyForm({
	message,
	name,
	onDone,
}: {
	message: DirectMessageEntry;
	name: string;
	onDone: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const id = useId();
	const [text, setText] = useState("");
	const reply = useReplyToDirectMessage();

	return (
		<form
			className="mt-2 flex flex-col gap-2"
			onSubmit={(event) => {
				event.preventDefault();
				reply.mutate(
					{ id: message.id, content: text },
					{
						onSuccess: () => {
							setText("");
						},
					},
				);
			}}
		>
			<label htmlFor={id} className={LABEL}>
				{t("owner.audit.replyLabel", { name })}
			</label>
			<textarea
				id={id}
				className={cn(FIELD, "min-h-24")}
				maxLength={DIRECT_MESSAGE_LIMITS.maxReply}
				value={text}
				onChange={(event) => {
					setText(event.target.value);
					reply.reset();
				}}
			/>
			<div className="flex flex-wrap items-center gap-2">
				<Button type="submit" disabled={text.trim() === "" || reply.isPending}>
					{t("owner.audit.send")}
				</Button>
				<Button type="button" variant="ghost" onClick={onDone}>
					{t("common.cancel")}
				</Button>
				{reply.isSuccess && (
					<p role="status" className="text-success text-sm">
						{t("owner.audit.sent", { name })}
					</p>
				)}
			</div>
			<Refusal error={reply.error} fallback="common.didNotWork" />
		</form>
	);
}
