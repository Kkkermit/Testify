import { type AutomodAction, type AutomodRuleSummary } from "@testify/shared";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Toggle, Warning } from "@/components/form";
import { Badge, cardClass, Button } from "@/components/primitives";
import { type TranslationKey } from "@/i18n";

const ACTION_KEY: Record<AutomodAction, TranslationKey> = {
	block: "automod.blocks",
	alert: "automod.alerts",
	timeout: "automod.timesOut",
	other: "automod.somethingElse",
};

export function RuleRow({
	rule,
	busy,
	failure,
	onToggle,
	onRemove,
}: {
	rule: AutomodRuleSummary;
	busy: boolean;
	failure: string | null;
	onToggle: (enabled: boolean) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	return (
		<li className={cardClass("compact", "flex flex-wrap items-center gap-3")}>
			<div className="min-w-0 flex-1">
				<div className="flex flex-wrap items-center gap-2">
					<h3 className="text-sm font-medium wrap-anywhere">{rule.name}</h3>
					{rule.fromBot && <Badge>{t("automod.addedByBot")}</Badge>}
				</div>
				<p className="text-muted-foreground text-xs">
					{rule.trigger}
					{rule.actions.length > 0 &&
						` — ${rule.actions.map((action) => t(ACTION_KEY[action])).join(t("common.listSeparator"))}`}
				</p>
			</div>

			<Toggle
				label={t("automod.enableRule", { name: rule.name })}
				hideLabel
				checked={rule.enabled}
				disabled={busy}
				onChange={onToggle}
			/>

			<Button
				variant="ghost"
				aria-label={t("automod.removeRule", { name: rule.name })}
				disabled={busy}
				onClick={onRemove}
			>
				<Trash2 size={16} aria-hidden="true" />
			</Button>
			{failure !== null && (
				<div className="basis-full">
					<Warning urgent>{failure}</Warning>
				</div>
			)}
		</li>
	);
}
