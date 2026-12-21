import { type FeedNotice } from "@testify/shared";
import { ThumbsUp } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Refusal } from "@/components/form";
import { Button } from "@/components/primitives";
import { useAcknowledgeNotice } from "@/features/notices/useNotices";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";

/** A notification that is not up any more leaves the page on the next read, so focus moves on before its card goes. */
function handOffFocus(from: HTMLElement | null): void {
	const card = from?.closest("li");
	const neighbour = card?.nextElementSibling ?? card?.previousElementSibling;
	const heading = document.querySelector("h1");
	const target = neighbour?.querySelector("button") ?? heading;
	if (target === heading) heading?.setAttribute("tabindex", "-1");
	target?.focus();
}

export function AckButton({ notice }: { notice: FeedNotice }): React.JSX.Element {
	const { t } = useTranslation();
	const acknowledge = useAcknowledgeNotice();
	const button = useRef<HTMLButtonElement>(null);
	const sending = useRef(false);
	const given = notice.acknowledged;

	return (
		<div className="flex flex-col items-start">
			<Button
				ref={button}
				variant="secondary"
				aria-disabled={given || undefined}
				aria-label={
					given ? t("notices.ackGiven", { total: notice.ackCount }) : t("notices.ackGive", { total: notice.ackCount })
				}
				className={cn(
					"tabular-nums",
					given && "border-primary/40 bg-primary/10 text-accent hover:bg-primary/10 cursor-default active:scale-100",
				)}
				onClick={() => {
					if (given || sending.current) return;
					sending.current = true;
					acknowledge.mutate(notice.id, {
						onError: (error) => {
							sending.current = false;
							if (error instanceof ApiError && error.status === 404) handOffFocus(button.current);
						},
					});
				}}
			>
				<ThumbsUp size={16} aria-hidden="true" fill={given ? "currentColor" : "none"} />
				{formatNumber(notice.ackCount)}
			</Button>
			<Refusal error={acknowledge.error} fallback="common.didNotWork" />
		</div>
	);
}
