import { type TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button, Card } from "@/components/primitives";
import { usePageTitle } from "@/hooks/usePageTitle";
import { ApiError } from "@/lib/api";

/** A 404 means the bot is not in the server, which is neither a refusal nor a bug. */
export function ErrorState({
	error,
	onRetry,
	as: Heading = "h1",
}: {
	error: unknown;
	onRetry?: () => void;
	as?: "h1" | "h2";
}): React.JSX.Element {
	const { t } = useTranslation();
	const { title, body, retryable } = describe(error, t);

	return (
		<Card role="alert" className="flex flex-col items-start gap-3">
			<Heading className="text-lg font-semibold">{title}</Heading>
			<p className="text-muted-foreground text-sm">{body}</p>
			<div className="flex gap-2">
				{retryable && onRetry !== undefined && (
					<Button onClick={onRetry} variant="secondary">
						{t("common.retry")}
					</Button>
				)}
				<Link
					to="/guilds"
					className="text-muted-foreground hover:text-foreground inline-flex items-center px-2 py-2 text-sm first:-ml-2"
				>
					{t("error.backToServers")}
				</Link>
			</div>
		</Card>
	);
}

/** For a guard that fails before any page has set a title of its own. */
export function ErrorPage({ error, onRetry }: { error: unknown; onRetry: () => void }): React.JSX.Element {
	const { t } = useTranslation();
	usePageTitle(describe(error, t).title);

	return <ErrorState error={error} onRetry={onRetry} />;
}

export function describe(error: unknown, t: TFunction): { title: string; body: string; retryable: boolean } {
	if (!(error instanceof ApiError)) {
		return { title: t("error.unreachableTitle"), body: t("error.unreachableBody"), retryable: true };
	}

	switch (error.code) {
		case "guild_not_found":
			return { title: t("error.botLeftTitle"), body: t("error.botLeftBody"), retryable: false };
		case "missing_manage_guild":
			return { title: t("error.cannotManageTitle"), body: t("error.cannotManageBody"), retryable: false };
		case "not_a_member":
			return { title: t("error.notAMemberTitle"), body: t("error.notAMemberBody"), retryable: false };
		case "not_granted":
			return { title: t("guilds.notGrantedTitle"), body: t("guilds.notGranted"), retryable: false };
		case "rate_limited":
			return { title: t("error.rateLimitedTitle"), body: error.message, retryable: true };
		case "setup_required":
			return { title: t("error.setupRequiredTitle"), body: t("error.setupRequiredBody"), retryable: false };
		default:
			return { title: t("error.unreachableTitle"), body: error.message, retryable: error.status >= 500 };
	}
}
