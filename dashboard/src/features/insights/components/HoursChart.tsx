import { busiestHour } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ChartReadout } from "@/components/primitives";
import { CHART_BAR } from "@/components/primitives/stateStyles";
import { barHeight, hourLabel } from "@/features/insights/insights.utils";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";

export function HoursChart({ hours }: { hours: number[] }): React.JSX.Element {
	const { t } = useTranslation();
	const max = Math.max(0, ...hours);
	const busiest = busiestHour(hours);

	return (
		<figure className="flex flex-col gap-3">
			<p className="text-sm">
				{busiest === null ? t("insights.noBusiestHour") : t("insights.busiestHour", { hour: hourLabel(busiest) })}
			</p>
			<ChartReadout label={t("insights.perHour")} column slide className="flex h-20 items-end gap-px">
				{hours.map((count, hour) => (
					<span
						key={hour}
						data-readout={`${hourLabel(hour)}: ${formatNumber(count)}`}
						className={cn(CHART_BAR, hour === busiest ? "bg-primary/70" : "bg-primary/25")}
						style={{ height: `${String(barHeight(count, max))}%` }}
					/>
				))}
			</ChartReadout>
			<div className="text-muted-foreground flex justify-between text-xs" aria-hidden="true">
				<span>{hourLabel(0)}</span>
				<span>{hourLabel(12)}</span>
				<span>{hourLabel(23)}</span>
			</div>
			<figcaption className="sr-only">
				<table>
					<caption>{t("insights.perHour")}</caption>
					<tbody>
						{hours.map((count, hour) => (
							<tr key={hour}>
								<th scope="row">{hourLabel(hour)}</th>
								<td>{formatNumber(count)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</figcaption>
		</figure>
	);
}
