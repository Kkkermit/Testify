import { useTranslation } from "react-i18next";
import { useDebounced } from "@/hooks/useDebounced";

const PAUSE_MS = 1000;

/** What a search found, for a reader who cannot see the list change. */
export function MatchCount({ query, count }: { query: string; count: number | undefined }): React.JSX.Element {
	const { t } = useTranslation();
	const found = query.trim() === "" || count === undefined ? "" : t("common.matches", { count });

	return (
		<span role="status" className="sr-only">
			{useDebounced(found, PAUSE_MS)}
		</span>
	);
}
