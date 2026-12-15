import { averagePerDay, INSIGHT_WINDOWS, type InsightWindow } from "@testify/shared";
import { MessageSquare, UserMinus, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	Avatar,
	Card,
	CARD_HEADING,
	SectionHeading,
	PageHeader,
	SegmentedControl,
	Skeleton,
	StatTile,
	UsageBars,
} from "@/components/primitives";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { ActivityChart } from "@/features/insights/components/ActivityChart";
import { HoursChart } from "@/features/insights/components/HoursChart";
import { MoveList } from "@/features/insights/components/MoveList";
import { ServerFactsCard } from "@/features/insights/components/ServerFactsCard";
import { INSIGHT_WINDOW_LABELS } from "@/features/insights/insights.utils";
import { useInsights } from "@/features/insights/useInsights";
import { usePageTitle } from "@/hooks/usePageTitle";
import { calendarDate } from "@/lib/datetime";
import { currentData } from "@/lib/queries";

export function InsightsPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const overview = useGuildOverview(guildId);
	const [days, setDays] = useState<InsightWindow>(7);
	const insights = useInsights(guildId, days);

	usePageTitle(t("insights.title"), overview.data?.name);

	const header = <PageHeader server={overview.data} title={t("insights.title")} subtitle={t("insights.subtitle")} />;
	if (insights.isError) {
		return (
			<>
				{header}
				<ErrorState as="h2" error={insights.error} onRetry={() => void insights.refetch()} />
			</>
		);
	}
	if (insights.isPending) {
		return (
			<>
				{header}
				<Skeleton className="h-96 w-full" />
			</>
		);
	}

	const report = insights.data;
	// The window's own figures wait for their answer; the server's facts and the switch stay on the last one.
	const results = currentData(insights);

	return (
		<>
			{header}

			<section aria-labelledby="insights-server" className="flex flex-col gap-3">
				<SectionHeading as="h2" id="insights-server">
					{t("insights.serverTitle")}
				</SectionHeading>
				<ServerFactsCard server={report.server} />
			</section>

			<section aria-labelledby="insights-activity" className="flex flex-col gap-4">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<SectionHeading as="h2" id="insights-activity">
						{t("insights.activityTitle")}
					</SectionHeading>
					<SegmentedControl
						label={t("insights.windowLabel")}
						segments={INSIGHT_WINDOWS.map((value) => ({ value, label: t(INSIGHT_WINDOW_LABELS[value]) }))}
						value={days}
						onChange={setDays}
					/>
				</div>
				{results === undefined ? (
					<Skeleton className="h-96 w-full" />
				) : (
					<>
						<p className="text-muted-foreground text-sm">
							{results.countingSince === null
								? t("insights.notCountingYet")
								: t("insights.countingSince", { date: calendarDate(results.countingSince) })}
						</p>

						<div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
							<StatTile label={t("insights.messages")} value={results.totals.messages} icon={MessageSquare} />
							<StatTile label={t("insights.activeMembers")} value={results.totals.activeMembers} icon={Users} />
							<StatTile label={t("insights.joined")} value={results.totals.joins} icon={UserPlus} />
							<StatTile label={t("insights.left")} value={results.totals.leaves} icon={UserMinus} />
						</div>

						<Card className="flex flex-col gap-4">
							<div>
								<h3 className={CARD_HEADING}>{t("insights.messagesPerDay")}</h3>
								<p className="text-muted-foreground text-sm">
									{t("insights.average", { average: averagePerDay(results.totals.messages, results.days) })}
								</p>
							</div>
							<ActivityChart days={results.daily} />
						</Card>

						<Card className="flex flex-col gap-4">
							<h3 className={CARD_HEADING}>{t("insights.hoursTitle")}</h3>
							<HoursChart hours={results.hours} />
						</Card>

						<div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
							<Card className="flex flex-col gap-3">
								<h3 className={CARD_HEADING}>{t("insights.topChannels")}</h3>
								<UsageBars
									empty={t("insights.noMessages")}
									rows={results.topChannels.map((channel) => ({
										id: channel.channelId,
										label: channel.name === null ? t("insights.deletedChannel") : `#${channel.name}`,
										count: channel.messages,
									}))}
								/>
							</Card>
							<Card className="flex flex-col gap-3">
								<h3 className={CARD_HEADING}>{t("insights.topMembers")}</h3>
								<UsageBars
									empty={t("insights.noMessages")}
									rows={results.topMembers.map((member) => ({
										id: member.userId,
										label: (
											<Link
												to={`/guilds/${guildId}/members/${member.userId}`}
												className="hover:text-accent flex items-center gap-2"
											>
												<Avatar name={member.name} url={member.avatarUrl} size={20} seed={member.userId} />
												<span className="min-w-0 truncate">{member.name}</span>
											</Link>
										),
										count: member.messages,
									}))}
								/>
							</Card>
						</div>
					</>
				)}
			</section>

			<section aria-labelledby="insights-moves" className="flex flex-col gap-3">
				<SectionHeading as="h2" id="insights-moves">
					{t("insights.movesTitle")}
				</SectionHeading>
				<div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
					<Card className="flex flex-col gap-3">
						<h3 className={CARD_HEADING}>{t("insights.recentJoins")}</h3>
						<MoveList guildId={guildId} moves={report.recentJoins} empty={t("insights.noJoins")} />
					</Card>
					<Card className="flex flex-col gap-3">
						<h3 className={CARD_HEADING}>{t("insights.recentLeaves")}</h3>
						<MoveList guildId={guildId} moves={report.recentLeaves} empty={t("insights.noLeaves")} />
					</Card>
				</div>
			</section>
		</>
	);
}
