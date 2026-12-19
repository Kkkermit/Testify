import { TRANSCRIPT_LIMITS, type TranscriptSummary } from "@testify/shared";
import { FileText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Card, CARD_HEADING, DividedList, EmptyState, HoverChevron, Skeleton } from "@/components/primitives";
import { useTranscripts } from "@/features/tickets/useTickets";
import { dateAndTime } from "@/lib/datetime";
import { personName } from "@/lib/people";

/** The closed tickets whose transcripts the reader could find in Discord, newest first, each opening its own page. */
export function ClosedTicketsCard({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const list = useTranscripts(guildId, true);

	return (
		<section aria-labelledby="closed-tickets-heading">
			<Card className="flex flex-col gap-4">
				<div>
					<h2 id="closed-tickets-heading" className={CARD_HEADING}>
						{t("tickets.closedTitle")}
					</h2>
					<p className="text-muted-foreground text-sm">
						{t("tickets.closedBody", { days: TRANSCRIPT_LIMITS.keepDays })}
					</p>
				</div>

				{list.isError ? (
					<ErrorState as="h2" error={list.error} onRetry={() => void list.refetch()} />
				) : list.data === undefined ? (
					<Skeleton className="h-32 w-full" />
				) : list.data.transcripts.length === 0 ? (
					<EmptyState
						icon={<FileText size={28} />}
						title={t("tickets.closedNone")}
						body={
							list.data.hidden > 0
								? t("tickets.closedHidden", { count: list.data.hidden })
								: t("tickets.closedNoneBody")
						}
					/>
				) : (
					<>
						<DividedList>
							{list.data.transcripts.map((transcript) => (
								<ClosedRow key={transcript.id} guildId={guildId} transcript={transcript} />
							))}
						</DividedList>
						{list.data.hidden > 0 && (
							<p className="text-muted-foreground text-sm">{t("tickets.closedHidden", { count: list.data.hidden })}</p>
						)}
					</>
				)}
			</Card>
		</section>
	);
}

function ClosedRow({ guildId, transcript }: { guildId: string; transcript: TranscriptSummary }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<li>
			<Link
				to={`/guilds/${guildId}/tickets/transcripts/${transcript.id}`}
				className="hover:bg-muted/60 group flex items-center gap-3 px-4 py-3 transition-colors duration-150"
			>
				<span className="min-w-0 flex-1">
					<span className="block text-sm font-medium wrap-anywhere">
						{t("tickets.ticketName", { id: transcript.ticketId })}
					</span>
					<span className="text-muted-foreground block text-xs wrap-anywhere">
						{t("tickets.closedMeta", {
							owner: personName(transcript.ownerName, t),
							closer: personName(transcript.closedByName, t),
							when: dateAndTime(transcript.closedAt),
						})}{" "}
						· {t("tickets.messages", { count: transcript.messageCount })}
					</span>
				</span>
				<HoverChevron />
			</Link>
		</li>
	);
}
