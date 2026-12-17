import { type ChannelSummary, type GiveawayRow as Row } from "@testify/shared";
import { Dices, Square, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Refusal } from "@/components/form";
import { Badge, Button, CARD_HEADING, cardClass } from "@/components/primitives";
import { canReroll } from "@/features/giveaways/giveaways.utils";
import { channelLabel } from "@/lib/channels";
import { dateAndTime, since } from "@/lib/datetime";

export function GiveawayRow({
	row,
	channels,
	busy,
	error,
	onEnd,
	onReroll,
	onDelete,
}: {
	row: Row;
	channels: ChannelSummary[];
	busy: boolean;
	error: Error | null;
	onEnd: () => void;
	onReroll: () => void;
	onDelete: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const channel = channelLabel(channels, row.channelId, t, "title");

	return (
		<li className={cardClass("compact", "flex flex-col gap-3")}>
			<div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
				<div className="min-w-0">
					<h3 className={CARD_HEADING}>{row.prize}</h3>
					<p className="text-muted-foreground text-xs">
						{channel} · {t("giveaways.winnerCount", { count: row.winnerCount })}
					</p>
				</div>
				{row.ended ? <Badge>{t("giveaways.ended")}</Badge> : <Badge tone="success">{t("giveaways.running")}</Badge>}
			</div>

			<dl className="text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-xs">
				<div className="flex gap-2">
					<dt>{t("giveaways.started")}</dt>
					<dd className="text-foreground">{since(row.startAt)}</dd>
				</div>
				<div className="flex gap-2">
					<dt>{t(row.ended ? "giveaways.drew" : "giveaways.draws")}</dt>
					<dd className="text-foreground">{dateAndTime(row.endAt)}</dd>
				</div>
				{row.ended && (
					<div className="flex min-w-0 gap-2">
						<dt>{t("giveaways.winners")}</dt>
						<dd className="text-foreground min-w-0 wrap-anywhere">
							{row.winners.length === 0
								? t("giveaways.nobodyEntered")
								: row.winners.map((winner) => winner.tag ?? winner.id).join(t("common.listSeparator"))}
						</dd>
					</div>
				)}
			</dl>

			<div className="flex flex-wrap gap-2">
				{!row.ended && (
					<Button variant="secondary" disabled={busy} onClick={onEnd}>
						<Square size={15} aria-hidden="true" />
						{t("giveaways.endNow")}
					</Button>
				)}
				{canReroll(row) && (
					<Button variant="secondary" disabled={busy} onClick={onReroll}>
						<Dices size={15} aria-hidden="true" />
						{t("giveaways.reroll")}
					</Button>
				)}
				<Button variant="ghost" disabled={busy} onClick={onDelete}>
					<Trash2 size={16} aria-hidden="true" />
					<span className="sr-only">{t("giveaways.deleteFor", { prize: row.prize })}</span>
				</Button>
			</div>
			<Refusal error={error} />
		</li>
	);
}
