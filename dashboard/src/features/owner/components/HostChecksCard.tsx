import { type CardFontSource, type RuntimeInfo } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Warning } from "@/components/form";
import { Card, CARD_HEADING, DataList } from "@/components/primitives";
import { type TranslationKey } from "@/i18n";
import { since } from "@/lib/datetime";

const FONT_LABELS: Record<CardFontSource, TranslationKey> = {
	system: "owner.fontSystem",
	bundled: "owner.fontBundled",
	missing: "owner.fontMissing",
};

const PROBLEM_LABELS: Record<RuntimeInfo["dashboardAddress"]["problems"][number], TranslationKey> = {
	local: "owner.addressLocal",
	http: "owner.addressHttp",
};

/** The two things a new host most often leaves wrong: where sign-in comes back to, and fonts for the cards. */
export function HostChecksCard({ info }: { info: RuntimeInfo }): React.JSX.Element {
	const { t } = useTranslation();
	const { configured, problems, elsewhere } = info.dashboardAddress;

	return (
		<Card className="flex flex-col gap-4">
			<div className="flex flex-col gap-2">
				<h2 className={CARD_HEADING}>{t("owner.hostChecks")}</h2>
				<p className="text-muted-foreground text-sm">{t("owner.hostChecksHint")}</p>
			</div>

			<DataList
				dense
				rows={[
					{
						label: t("owner.dashboardAddress"),
						value: configured ?? t("owner.addressNotSet"),
						mono: configured !== null,
					},
					{ label: t("owner.cardFontsEmoji"), value: t(FONT_LABELS[info.cardFonts.emoji]) },
					{ label: t("owner.cardFontsCjk"), value: t(FONT_LABELS[info.cardFonts.cjk]) },
				]}
			/>

			{problems.map((problem) => (
				<Warning key={problem}>{t(PROBLEM_LABELS[problem])}</Warning>
			))}
			{(info.cardFonts.emoji === "missing" || info.cardFonts.cjk === "missing") && (
				<Warning>{t("owner.fontMissingHint")}</Warning>
			)}

			{elsewhere.length > 0 && (
				<section aria-labelledby="host-elsewhere" className="flex flex-col gap-2">
					<h3 id="host-elsewhere" className="text-sm font-semibold">
						{t("owner.elsewhereTitle")}
					</h3>
					<p className="text-muted-foreground text-sm">{t("owner.elsewhereHint")}</p>
					<ul className="flex flex-col gap-1 text-sm">
						{elsewhere.map((visit) => (
							<li key={visit.host} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
								<span className="font-mono wrap-anywhere">{visit.host}</span>
								<span className="text-muted-foreground text-xs">
									{t("owner.elsewhereRow", { count: visit.count, time: since(visit.lastAt) })}
								</span>
							</li>
						))}
					</ul>
				</section>
			)}
		</Card>
	);
}
