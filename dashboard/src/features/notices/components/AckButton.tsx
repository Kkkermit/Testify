import { type FeedNotice } from "@testify/shared";
import { ThumbsUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Refusal } from "@/components/form";
import { Button } from "@/components/primitives";
import { useAcknowledgeNotice } from "@/features/notices/useNotices";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";

/** Optional and once per person: given here or in Discord, it shows as given and cannot be taken back. */
export function AckButton({ notice }: { notice: FeedNotice }): React.JSX.Element {
	const { t } = useTranslation();
	const acknowledge = useAcknowledgeNotice();
	const given = notice.acknowledged;

	return (
		<div className="flex flex-col items-start gap-2">
			<Button
				variant="secondary"
				aria-disabled={given || undefined}
				aria-label={
					given ? t("notices.ackGiven", { total: notice.ackCount }) : t("notices.ackGive", { total: notice.ackCount })
				}
				className={cn(given && "border-primary/40 bg-primary/10 text-accent hover:bg-primary/10 cursor-default")}
				onClick={() => {
					if (!given) acknowledge.mutate(notice.id);
				}}
			>
				<ThumbsUp size={16} aria-hidden="true" fill={given ? "currentColor" : "none"} />
				{formatNumber(notice.ackCount)}
			</Button>
			<Refusal error={acknowledge.error} fallback="common.didNotWork" />
		</div>
	);
}
