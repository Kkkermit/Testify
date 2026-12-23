import { type TranscriptView } from "@testify/shared";
import { ExternalLink, FileX } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Refusal, Warning } from "@/components/form";
import { Button, Card, DataList, EmptyState, PageHeader, SectionHeading, Skeleton } from "@/components/primitives";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { hasLinkedFiles, TranscriptMessages } from "@/features/tickets/components/TranscriptMessages";
import { PicturesProvider } from "@/features/tickets/components/TranscriptPictures";
import { useDeleteTranscript, useTranscript } from "@/features/tickets/useTickets";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { usePageTitle } from "@/hooks/usePageTitle";
import { ApiError } from "@/lib/api";
import { dateAndTime } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";
import { personName } from "@/lib/people";

/** Refusals that mean there is nothing to read, said in words rather than as an error to retry. */
const NOTHING_TO_READ: Record<
	string,
	"tickets.transcriptMissing" | "tickets.transcriptGone" | "tickets.transcriptUnreadable"
> = {
	transcript_not_found: "tickets.transcriptMissing",
	transcript_gone: "tickets.transcriptGone",
	transcript_unreadable: "tickets.transcriptUnreadable",
};

export function TranscriptPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "", transcriptId = "" } = useParams();
	const overview = useGuildOverview(guildId);
	const view = useTranscript(guildId, transcriptId);

	const title =
		view.data === undefined
			? t("tickets.transcriptTitle")
			: t("tickets.ticketName", { id: view.data.summary.ticketId });
	usePageTitle(title, overview.data?.name);
	const back = { to: `/guilds/${guildId}/tickets`, label: t("tickets.title") };

	const reason = view.error instanceof ApiError ? NOTHING_TO_READ[view.error.code] : undefined;

	return (
		<>
			<PageHeader server={overview.data} title={title} subtitle={t("tickets.transcriptSubtitle")} back={back} />

			{reason !== undefined ? (
				<Card>
					<EmptyState icon={<FileX size={28} />} title={t("tickets.transcriptUnavailable")} body={t(reason)} />
				</Card>
			) : view.isError ? (
				<ErrorState error={view.error} onRetry={() => void view.refetch()} />
			) : view.data === undefined ? (
				<Skeleton className="h-96 w-full" />
			) : (
				<Transcript guildId={guildId} view={view.data} />
			)}
		</>
	);
}

function Transcript({ guildId, view }: { guildId: string; view: TranscriptView }): React.JSX.Element {
	const { t } = useTranslation();
	const { transcript, summary } = view;
	const nameOf = (id: string | null): string =>
		id === null ? t("tickets.nobody") : personName(transcript.people[id]?.name ?? t("tickets.unknownUser"), t);
	const hasFiles = hasLinkedFiles(transcript);

	return (
		<>
			<section aria-labelledby="transcript-details" className="flex flex-col gap-3">
				<SectionHeading as="h2" id="transcript-details">
					{t("tickets.transcriptDetails")}
				</SectionHeading>
				<Card className="flex flex-col p-0">
					<DataList
						rows={[
							{ label: t("tickets.openedBy"), value: nameOf(transcript.ownerId) },
							{ label: t("tickets.claimedByLabel"), value: nameOf(transcript.claimedById) },
							{ label: t("tickets.closedBy"), value: nameOf(transcript.closedById) },
							{ label: t("tickets.openedAt"), value: dateAndTime(transcript.openedAt) },
							{ label: t("tickets.closedAt"), value: dateAndTime(transcript.closedAt) },
							{ label: t("tickets.messageCount"), value: formatNumber(transcript.messages.length) },
							{
								label: t("tickets.postedIn"),
								value: summary.channelName === null ? t("tickets.unknownChannel") : `#${summary.channelName}`,
							},
						]}
					/>
					<div className="border-border flex flex-wrap items-center gap-4 border-t px-6 py-4">
						<a
							href={view.discordUrl}
							target="_blank"
							rel="noopener noreferrer"
							className="text-accent inline-flex min-h-11 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
						>
							{t("tickets.openInDiscord")}
							<ExternalLink size={14} aria-hidden="true" />
						</a>
						{view.canDelete && <DeleteTranscript guildId={guildId} view={view} />}
					</div>
				</Card>
			</section>

			{transcript.earlierLeftOut && <Warning>{t("tickets.earlierLeftOut")}</Warning>}
			{hasFiles && <p className="text-muted-foreground text-sm">{t("tickets.filesExpire")}</p>}

			<section aria-labelledby="transcript-messages" className="flex flex-col gap-3">
				<SectionHeading as="h2" id="transcript-messages" count={transcript.messages.length}>
					{t("tickets.messageCount")}
				</SectionHeading>
				<Card className="p-0">
					{transcript.messages.length === 0 ? (
						<p className="text-muted-foreground px-6 py-4 text-sm">{t("tickets.noMessages")}</p>
					) : (
						<PicturesProvider value={view.images}>
							<TranscriptMessages transcript={transcript} />
						</PicturesProvider>
					)}
				</Card>
			</section>
		</>
	);
}

function DeleteTranscript({ guildId, view }: { guildId: string; view: TranscriptView }): React.JSX.Element {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const remove = useDeleteTranscript(guildId);
	const [confirming, setConfirming] = useState(false);
	const box = useFocusAcross(confirming);
	const channel = view.summary.channelName ?? t("tickets.unknownChannel");

	if (!confirming) {
		return (
			<div ref={box}>
				<Button
					variant="secondary"
					onClick={() => {
						setConfirming(true);
					}}
				>
					{t("tickets.deleteTranscript")}
				</Button>
			</div>
		);
	}

	return (
		<div ref={box} className="border-destructive/40 rounded-field flex w-full flex-col gap-3 border p-3">
			<p className="text-sm">{t("tickets.deleteTranscriptWarning", { channel })}</p>
			<div className="flex flex-wrap gap-3">
				<Button
					variant="destructive"
					disabled={remove.isPending}
					onClick={() => {
						remove.mutate(view.summary.id, {
							onSuccess: () => {
								void navigate(`/guilds/${guildId}/tickets`);
							},
						});
					}}
				>
					{t("tickets.deleteTranscriptConfirm")}
				</Button>
				<Button
					variant="ghost"
					onClick={() => {
						setConfirming(false);
					}}
				>
					{t("common.cancel")}
				</Button>
			</div>
			<Refusal error={remove.error} />
		</div>
	);
}
