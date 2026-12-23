import { articlesByTopic } from "@testify/shared";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Card, CARD_HEADING, Skeleton } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { ArticleBody } from "@/features/help/components/ArticleBody";
import { TOPIC_LABELS } from "@/features/help/help.labels";
import { useSupportArticle, useSupportSearch } from "@/features/help/useSupport";
import { SiteError } from "@/features/site/components/SiteError";
import { isRefusal } from "@/lib/api";
import { cn } from "@/lib/cn";

export function Guides({ articleId }: { articleId: string | null }): React.JSX.Element {
	return articleId === null ? <GuideList /> : <Guide id={articleId} />;
}

function GuideList(): React.JSX.Element {
	const { t } = useTranslation();
	const { entries, index } = useSupportSearch();
	const groups = articlesByTopic(entries);

	if (index.isError) return <Unreachable retry={() => void index.refetch()} />;
	if (entries.length === 0) return <Skeleton className="h-64 w-full" />;

	return (
		<div className="grid items-start gap-4 md:grid-cols-2 [&>*]:min-w-0">
			{groups.map((group) => (
				<Card key={group.topic} className="flex flex-col gap-3">
					<h2 className={CARD_HEADING}>{t(TOPIC_LABELS[group.topic])}</h2>
					<ul className="flex flex-col gap-1">
						{group.articles.map((article) => (
							<li key={article.id}>
								<Link
									to={`/docs/guides/${article.id}`}
									lang="en"
									className={cn(INLINE_TARGET, "text-muted-foreground hover:text-foreground text-sm")}
								>
									{article.title}
								</Link>
							</li>
						))}
					</ul>
				</Card>
			))}
		</div>
	);
}

function Unreachable({ retry }: { retry: () => void }): React.JSX.Element {
	const { t } = useTranslation();
	return <SiteError title={t("error.unreachableTitle")} body={t("error.unreachableBody")} onRetry={retry} />;
}

function Guide({ id }: { id: string }): React.JSX.Element {
	const { t } = useTranslation();
	const reply = useSupportArticle(id);

	const back = (
		<Link to="/docs/guides" className={cn(INLINE_TARGET, "text-muted-foreground hover:text-foreground gap-2 text-sm")}>
			<ArrowLeft size={15} aria-hidden="true" />
			{t("docs.guides.back")}
		</Link>
	);

	if (reply.isError) {
		return (
			<div className="flex flex-col gap-4">
				{back}
				{isRefusal(reply.error) ? (
					<SiteError title={t("docs.guides.missingTitle")} body={t("docs.guides.missingBody")} />
				) : (
					<Unreachable retry={() => void reply.refetch()} />
				)}
			</div>
		);
	}

	const article = reply.data?.answer;
	if (article === undefined) return <Skeleton className="h-64 w-full" />;

	return (
		<div className="flex flex-col gap-4">
			{back}
			{article === null ? (
				<SiteError title={t("docs.guides.missingTitle")} body={t("docs.guides.missingBody")} />
			) : (
				<Card className="flex flex-col gap-4">
					<h1 lang="en" className="font-display text-xl font-bold tracking-tight">
						{article.title}
					</h1>
					<ArticleBody body={article.body} heading="h2" />
					{(reply.data?.related.length ?? 0) > 0 && (
						<div className="border-border flex flex-col gap-2 border-t pt-4">
							<h2 className="text-muted-foreground text-sm font-medium">{t("docs.guides.related")}</h2>
							<ul className="flex flex-wrap gap-2">
								{reply.data?.related.map((link) => (
									<li key={link.id}>
										<Link
											to={`/docs/guides/${link.id}`}
											lang="en"
											className="bg-muted hover:text-foreground text-muted-foreground rounded-chip inline-flex min-h-6 items-center px-2 text-sm"
										>
											{link.title}
										</Link>
									</li>
								))}
							</ul>
						</div>
					)}
				</Card>
			)}
		</div>
	);
}
