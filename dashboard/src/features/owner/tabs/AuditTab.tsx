import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Warning } from "@/components/form";
import { Card, Figure, SegmentedControl, Skeleton } from "@/components/primitives";
import { AuditActivity } from "@/features/owner/components/AuditActivity";
import { DirectMessages } from "@/features/owner/components/DirectMessages";
import { FigureStrip } from "@/features/owner/components/FigureStrip";
import { useActivitySummary } from "@/features/owner/useAudit";
import { formatNumber } from "@/lib/intl";

type AuditView = "activity" | "messages";

/** Everything done with the bot and the dashboard, and the direct messages it was sent: two views, each read alone. */
export function AuditTab(): React.JSX.Element {
	const { t } = useTranslation();
	const [view, setView] = useState<AuditView>("activity");

	return (
		<div className="flex flex-col gap-4">
			<LastDay />
			<SegmentedControl
				label={t("owner.audit.view")}
				segments={[
					{ value: "activity", label: t("owner.audit.viewActivity") },
					{ value: "messages", label: t("owner.audit.viewMessages") },
				]}
				value={view}
				onChange={setView}
			/>
			{view === "activity" ? <AuditActivity /> : <DirectMessages />}
		</div>
	);
}

/** Its own read, so figures that will not load leave the trail itself working. */
function LastDay(): React.JSX.Element {
	const { t } = useTranslation();
	const summary = useActivitySummary();

	return (
		<Card padding="none" className="overflow-hidden">
			<h2 className="px-6 pt-4 text-sm font-semibold">{t("owner.audit.lastDay")}</h2>
			{summary.isPending ? (
				<Skeleton className="m-6 h-14" />
			) : summary.data === undefined ? (
				<div className="p-4">
					<Warning>
						{t("owner.audit.lastDayFailed")}{" "}
						<button type="button" className="underline" onClick={() => void summary.refetch()}>
							{t("common.tryAgain")}
						</button>
					</Warning>
				</div>
			) : (
				<FigureStrip>
					<Figure label={t("owner.audit.actions")} value={formatNumber(summary.data.total)} />
					<Figure
						label={t("owner.audit.failedOrRefused")}
						value={formatNumber(summary.data.failed + summary.data.refused)}
						{...(summary.data.failed > 0 ? { tone: "text-destructive-text" } : {})}
					/>
					<Figure label={t("owner.audit.developerRuns")} value={formatNumber(summary.data.developer)} />
					<Figure label={t("owner.audit.directMessages")} value={formatNumber(summary.data.directMessages)} />
				</FigureStrip>
			)}
		</Card>
	);
}
