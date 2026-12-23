import { useIsFetching } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useDebounced } from "@/hooks/useDebounced";

const SLOW_MS = 1000;

export function LoadingAnnouncer(): React.JSX.Element {
	const { t } = useTranslation();
	const waiting = useIsFetching({ predicate: ({ state }) => state.status === "pending" }) > 0;

	return (
		<p role="status" className="sr-only">
			{useDebounced(waiting, SLOW_MS) && waiting ? t("common.loading") : ""}
		</p>
	);
}
