import { type InsightDay } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ChartReadout } from "@/components/primitives";
import { CHART_BAR } from "@/components/primitives/stateStyles";
import { barHeight } from "@/features/insights/insights.utils";
import { cn } from "@/lib/cn";
import { calendarDate } from "@/lib/datetime";
import { formatNumber } from "@/lib/intl";

export function ActivityChart({ days }: { days: InsightDay[] }): React.JSX.Element {
	const { t } = useTranslation();
	const max = Math.max(0, ...days.map((day) => day.messages));

	return (
		<figure className="flex flex-col gap-2">
			<ChartReadout label={t("insights.perDay")} column slide className="flex h-32 items-end gap-px">
				{days.map((day) => (
					<span
						key={day.day}
						data-readout={`${calendarDate(day.day)}: ${formatNumber(day.messages)}`}
						className={cn(CHART_BAR, "bg-primary/30 hover:bg-primary/60 transition-colors duration-150")}
						style={{ height: `${String(barHeight(day.messages, max))}%` }}
					/>
				))}
			</ChartReadout>
			<div className="text-muted-foreground flex justify-between text-xs" aria-hidden="true">
				<span>{calendarDate(days[0]?.day ?? "")}</span>
				<span>{calendarDate(days.at(-1)?.day ?? "")}</span>
			</div>
			<figcaption className="sr-only">
				<table>
					<caption>{t("insights.perDay")}</caption>
					<thead>
						<tr>
							<th scope="col">{t("insights.day")}</th>
							<th scope="col">{t("insights.messages")}</th>
							<th scope="col">{t("insights.joined")}</th>
							<th scope="col">{t("insights.left")}</th>
						</tr>
					</thead>
					<tbody>
						{days.map((day) => (
							<tr key={day.day}>
								<th scope="row">{calendarDate(day.day)}</th>
								<td>{formatNumber(day.messages)}</td>
								<td>{formatNumber(day.joins)}</td>
								<td>{formatNumber(day.leaves)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</figcaption>
		</figure>
	);
}
