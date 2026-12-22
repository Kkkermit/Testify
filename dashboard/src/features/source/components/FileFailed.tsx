import { type UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SiteError } from "@/features/site/components/SiteError";
import { ApiError } from "@/lib/api";

export function FileFailed({ file }: { file: UseQueryResult }): React.JSX.Element {
	const { t } = useTranslation();
	// The hour's files are spent, or this reader is going faster than the page allows anybody.
	const busy = file.error instanceof ApiError && (file.error.code === "source_busy" || file.error.status === 429);

	return (
		<SiteError
			title={t("source.fileFailedTitle")}
			body={t(busy ? "source.fileBusyBody" : "source.fileFailedBody")}
			onRetry={() => {
				void file.refetch();
			}}
		/>
	);
}
