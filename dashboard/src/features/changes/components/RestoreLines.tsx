import { useTranslation } from "react-i18next";
import { type RestoreLine } from "@/features/changes/restore.utils";

export function RestoreLines({
	lines,
	next,
}: {
	lines: readonly RestoreLine[];
	next: "restore.backTo" | "backup.after";
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<dl className="grid w-full gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
			{lines.map((line) => (
				<div key={line.field} className="contents">
					<dt className="font-medium">{line.label}</dt>
					<dd className="flex min-w-0 flex-col gap-1 break-words">
						<span className="text-muted-foreground">{t("restore.now", { value: line.now })}</span>
						<span>{t(next, { value: line.back })}</span>
					</dd>
				</div>
			))}
		</dl>
	);
}
