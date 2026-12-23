import { type AutoResponder, autoResponderBlocked, type AutoResponderInput } from "@testify/shared";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Warning } from "@/components/form";
import { Button, cardClass } from "@/components/primitives";
import { MATCH_LABELS } from "@/features/auto-responders/autoResponders.utils";
import { ResponderFields } from "@/features/auto-responders/components/ResponderFields";
import { useDraft } from "@/hooks/useDraft";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { problemText } from "@/lib/problemText";
import { markupWarning, textChanged } from "@/lib/sanitise";

export function ResponderRow({
	responder,
	others,
	saving,
	failure,
	onSave,
	onRemove,
}: {
	responder: AutoResponder;
	others: readonly AutoResponder[];
	saving: boolean;
	failure: string | null;
	onSave: (next: AutoResponderInput) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const saved: AutoResponderInput = { trigger: responder.trigger, match: responder.match, reply: responder.reply };
	const [draft, setDraft] = useDraft(saved);
	const dirty =
		textChanged(draft.trigger, responder.trigger) ||
		draft.match !== responder.match ||
		textChanged(draft.reply, responder.reply);
	const box = useFocusAcross(dirty, { onTouch: false });
	const blocked = problemText(autoResponderBlocked(draft, others), t) ?? markupWarning(draft.reply);

	return (
		<li ref={box} className={cardClass("compact", "flex flex-col gap-3")}>
			<LeaveGuard when={dirty && !saving} />
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h3 className="text-sm font-medium break-all">{responder.trigger}</h3>
				<span className="text-muted-foreground text-xs">{t(MATCH_LABELS[responder.match])}</span>
			</div>

			<ResponderFields id={`responder-${responder.id}`} value={draft} onChange={setDraft} />

			<div className="flex flex-wrap items-center gap-3">
				{dirty && (
					<Button
						disabled={saving || blocked !== null}
						onClick={() => {
							onSave(draft);
						}}
					>
						{t("common.save")}
					</Button>
				)}
				<Button
					variant="ghost"
					aria-label={t("autoResponders.removeFor", { trigger: responder.trigger })}
					onClick={onRemove}
					disabled={saving}
					className="ml-auto"
				>
					<Trash2 size={16} aria-hidden="true" />
				</Button>
			</div>

			{dirty && blocked !== null && <Warning>{blocked}</Warning>}
			{failure !== null && <Warning urgent>{failure}</Warning>}
		</li>
	);
}
