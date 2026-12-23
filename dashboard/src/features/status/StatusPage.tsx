import { type UseQueryResult } from "@tanstack/react-query";
import { type StatusDetails, type StatusLevel, type StatusResponse } from "@testify/shared";
import {
	AlertTriangle,
	CheckCircle2,
	CircleHelp,
	Clock,
	Database,
	ExternalLink,
	Gauge,
	Radio,
	XCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Button, Card, CARD_HEADING, PageHeader, Skeleton, StatTile, TILE_ROW } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { useBot } from "@/features/auth/useBot";
import { useReader } from "@/features/auth/useReader";
import { TrailBack } from "@/features/site/components/TrailBack";
import { RecentStrip } from "@/features/status/components/RecentStrip";
import { StatusChecks } from "@/features/status/components/StatusChecks";
import { UptimeStrip } from "@/features/status/components/UptimeStrip";
import { averageUptime, HEADLINE, millis, uptimePercent } from "@/features/status/status.utils";
import { useStatus, useStatusDetails } from "@/features/status/useStatus";
import { usePageTitle } from "@/hooks/usePageTitle";
import { BUILT_IN_BOT_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { formatUptime, clockTime, dateAndTime } from "@/lib/datetime";

const HEADLINE_ICON = { operational: CheckCircle2, degraded: AlertTriangle, down: XCircle, unknown: CircleHelp };
const HEADLINE_TINT = {
	operational: "text-success",
	degraded: "text-warning",
	down: "text-destructive-text",
	unknown: "text-muted-foreground",
};

export function StatusPage(): React.JSX.Element {
	const { t } = useTranslation();
	usePageTitle(t("status.title"));

	const bot = useBot();
	const reader = useReader();
	const status = useStatus();
	const details = useStatusDetails({ enabled: reader.signedIn });
	const name = bot.data?.name ?? BUILT_IN_BOT_NAME;

	const header = (
		<>
			<TrailBack />
			<PageHeader title={t("status.title")} subtitle={t("status.subtitle", { name })} />
		</>
	);

	if (status.isPending || (status.data !== undefined && reader.isPending)) {
		return (
			<>
				{header}
				<Skeleton className="h-40 w-full" />
			</>
		);
	}

	if (status.data === undefined) {
		return (
			<>
				{header}
				<Card className="flex flex-col items-start gap-3">
					<Headline level="down" text={t("status.unreachable", { name })} />
					<p className="text-muted-foreground text-sm">{t("status.unreachableBody")}</p>
					<Button variant="secondary" onClick={() => void status.refetch()}>
						{t("common.retry")}
					</Button>
				</Card>
			</>
		);
	}

	const report = status.data;
	const stale = status.isError;

	return (
		<>
			{header}

			<Card className="flex flex-col gap-3">
				{/* Only the headline is live, so a poll that changes nothing but the clock is not read out. */}
				<div aria-live="polite">
					{stale ? (
						<Headline level="down" text={t("status.unreachable", { name })} />
					) : (
						<Headline level={report.level} text={t(HEADLINE[report.level])} />
					)}
				</div>
				<p className="text-muted-foreground text-sm">
					{stale
						? t("status.lastHeard", { time: dateAndTime(report.checkedAt) })
						: t("status.onlineFor", {
								uptime: formatUptime(report.uptimeMs),
								started: dateAndTime(report.startedAt),
							})}
				</p>
				{report.paused && <p className="text-warning text-sm">{t("status.paused")}</p>}
				<p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
					<span>{t("status.version", { version: report.version })}</span>
					{bot.data !== undefined && (
						<a
							href={`${bot.data.repositoryUrl}/releases`}
							target="_blank"
							rel="noreferrer"
							className={cn(INLINE_TARGET, "text-accent gap-2 hover:underline")}
						>
							{t("owner.releases")}
							<ExternalLink size={14} aria-hidden="true" />
						</a>
					)}
				</p>
				<p className="text-muted-foreground text-xs">{t("status.checkedAt", { time: clockTime(report.checkedAt) })}</p>
			</Card>

			<div className={cn(TILE_ROW, !reader.signedIn && "lg:flex")}>
				<StatTile label={t("status.uptime")} value={formatUptime(report.uptimeMs)} icon={Clock} />
				<StatTile
					label={t("status.gateway")}
					value={millis(report.gatewayPingMs)}
					icon={Radio}
					hint={t("status.gatewayHint")}
				/>
				{reader.signedIn && <DetailTiles details={details.data} />}
			</div>

			<History report={report} />

			{reader.signedIn && <Details details={details} />}
			{reader.canSignIn && !reader.signedIn && <SignInForMore />}
		</>
	);
}

function Headline({ level, text }: { level: StatusLevel; text: string }): React.JSX.Element {
	const Icon = HEADLINE_ICON[level];

	return (
		<h2 className="font-display flex items-center gap-3 text-xl font-bold tracking-tight">
			<Icon size={24} aria-hidden="true" className={cn("shrink-0", HEADLINE_TINT[level])} />
			{text}
		</h2>
	);
}

function DetailTiles({ details }: { details: StatusDetails | undefined }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<>
			<StatTile
				label={t("status.database")}
				value={millis(details?.database.pingMs ?? null)}
				icon={Database}
				hint={t("status.databaseHint")}
			/>
			<StatTile
				label={t("status.commands")}
				value={millis(details?.commands.p95Ms ?? null)}
				icon={Gauge}
				hint={t("status.commandsHint")}
			/>
		</>
	);
}

function Details({ details }: { details: UseQueryResult<StatusDetails> }): React.JSX.Element {
	if (details.data !== undefined) return <StatusChecks details={details.data} />;
	if (details.isError) {
		return <ErrorState as="h2" error={details.error} onRetry={() => void details.refetch()} />;
	}

	return <Skeleton className="h-64 w-full" />;
}

function SignInForMore(): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Card className="flex flex-col items-start gap-3">
			<h2 className={CARD_HEADING}>{t("status.moreTitle")}</h2>
			<p className="text-muted-foreground max-w-prose text-sm">{t("status.moreBody")}</p>
			<Link
				to={`/sign-in?returnTo=${encodeURIComponent("/status")}`}
				className={cn(INLINE_TARGET, "text-accent text-sm font-medium hover:underline")}
			>
				{t("auth.signIn")}
			</Link>
		</Card>
	);
}

function History({ report }: { report: StatusResponse }): React.JSX.Element {
	const { t } = useTranslation();
	const average = averageUptime(report.days);

	return (
		<Card className="flex flex-col gap-6">
			<section className="flex flex-col gap-3">
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<h2 className={CARD_HEADING}>{t("status.lastThirtyDays")}</h2>
					<span className="text-muted-foreground text-sm tabular-nums">
						{average === null ? t("status.noData") : t("status.upFor", { share: uptimePercent(average) })}
					</span>
				</div>
				<UptimeStrip days={report.days} />
			</section>

			<section className="flex flex-col gap-3">
				<h2 className={CARD_HEADING}>{t("status.lastDay")}</h2>
				<RecentStrip buckets={report.recent} />
			</section>

			<p className="text-muted-foreground text-xs">{t("status.historyNote")}</p>
		</Card>
	);
}
