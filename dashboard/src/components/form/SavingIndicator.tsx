import { Check, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";

export type SavingState = "idle" | "saving" | "saved";

export function SavingIndicator({ state }: { state: SavingState }): React.JSX.Element {
	const { t } = useTranslation();
	return (
		<span
			className={cn(
				"flex items-center gap-2 text-xs",
				state === "saved" ? "text-success" : "text-muted-foreground",
				// Out of the layout, or the empty box takes a line and a gap of its own on a phone.
				state === "idle" && "sr-only",
			)}
			role="status"
			aria-live="polite"
		>
			{state === "saving" && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
			{state === "saved" && <Check size={13} aria-hidden="true" />}
			{state === "saving" ? t("common.savingEllipsis") : state === "saved" ? t("common.saved") : ""}
		</span>
	);
}

export function savingStateOf(pending: boolean, settled: boolean): SavingState {
	return pending ? "saving" : settled ? "saved" : "idle";
}
