import { useTranslation } from "react-i18next";
import { useDebounced } from "@/hooks/useDebounced";

const PAUSE_MS = 1000;

/** Read out once typing pauses, because a count said on every key talks over the typing. */
export function Counter({ used, max }: { used: number; max: number }): React.JSX.Element {
	const { t } = useTranslation();
	const settled = useDebounced(used, PAUSE_MS);

	return (
		<>
			<span aria-hidden="true" className="text-muted-foreground text-xs tabular-nums">
				{t("common.partOf", { part: used, whole: max })}
			</span>
			<span className="sr-only" aria-live="polite">
				{t("common.partOf", { part: settled, whole: max })}
			</span>
		</>
	);
}
