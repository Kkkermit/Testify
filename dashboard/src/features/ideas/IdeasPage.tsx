import { type IdeaFilter } from "@testify/shared";
import { Lightbulb } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { useUndo } from "@/app/undo";
import { postableChannels, Refusal, SavingIndicator, savingStateOf, Warning } from "@/components/form";
import {
	Card,
	EmptyState,
	SectionHeading,
	PageHeader,
	Pager,
	SegmentedControl,
	Skeleton,
	Summary,
} from "@/components/primitives";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { IdeaItem } from "@/features/ideas/components/IdeaItem";
import { IdeaSettings } from "@/features/ideas/components/IdeaSettings";
import { IDEA_FILTERS, ideaFilterFrom, ideaSummary } from "@/features/ideas/ideas.utils";
import {
	useDecideIdea,
	useIdeaList,
	useIdeaSettings,
	useRemoveIdea,
	useSaveIdeaSettings,
} from "@/features/ideas/useIdeas";
import { useChannels } from "@/features/levelling/useLevelling";
import { usePageTitle } from "@/hooks/usePageTitle";
import { type TranslationKey } from "@/i18n";
import { channelLabel } from "@/lib/channels";
import { pageCount, pageFrom } from "@/lib/paging";
import { currentData } from "@/lib/queries";

const FILTER_LABEL: Record<IdeaFilter, TranslationKey> = {
	all: "ideas.filterAll",
	open: "ideas.filterOpen",
	accepted: "ideas.filterAccepted",
	declined: "ideas.filterDeclined",
};

export function IdeasPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const filter = ideaFilterFrom(params.get("status"));
	const page = pageFrom(params.get("page"));

	const settings = useIdeaSettings(guildId);
	const list = useIdeaList(guildId, filter, page);
	const results = currentData(list);
	const channels = useChannels(guildId);
	const overview = useGuildOverview(guildId);
	const save = useSaveIdeaSettings(guildId);
	const decide = useDecideIdea(guildId);
	const remove = useRemoveIdea(guildId);
	const undo = useUndo();

	usePageTitle(t("ideas.title"), overview.data?.name);

	if (settings.isLoadingError) return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
	if (channels.isLoadingError) return <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />;
	if (settings.isPending || channels.isPending) return <Skeleton className="h-96 w-full" />;

	const busy = decide.isPending || remove.isPending;
	const postable = postableChannels(channels.data);
	const channel = channelLabel(postable, settings.data.channelId, t);
	const counts = settings.data.counts;
	const countOf = (value: IdeaFilter): number =>
		value === "all" ? counts.open + counts.accepted + counts.declined : counts[value];

	function showIdeas(next: { status?: IdeaFilter; page?: number }): void {
		const query = new URLSearchParams(params);
		if (next.status !== undefined) {
			query.set("status", next.status);
			query.delete("page");
		}
		if (next.page !== undefined) query.set("page", String(next.page));
		setParams(query);
	}

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("ideas.title")}
				subtitle={t("ideas.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending || busy, save.isSuccess)} />}
			/>

			<Summary>{ideaSummary(settings.data, channel, t)}</Summary>
			{postable.some(({ id }) => id === settings.data.channelId) && !settings.data.canSend && (
				<Warning>{t("common.cannotPostIn", { channel })}</Warning>
			)}

			<IdeaSettings
				settings={settings.data}
				channels={postable}
				saving={save.isPending}
				onChange={(patch) => {
					save.mutate(patch);
				}}
			/>
			<Refusal error={save.error} />

			<section aria-labelledby="ideas-heading" className="flex flex-col gap-3">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<SectionHeading as="h2" id="ideas-heading">
						{t("ideas.posted")}
					</SectionHeading>
					<SegmentedControl
						label={t("ideas.filter")}
						value={filter}
						segments={IDEA_FILTERS.map((value) => ({
							value,
							label: t(FILTER_LABEL[value], { count: countOf(value) }),
						}))}
						onChange={(status) => {
							showIdeas({ status });
						}}
					/>
				</div>

				{list.isLoadingError ? (
					<ErrorState as="h2" error={list.error} onRetry={() => void list.refetch()} />
				) : results === undefined ? (
					<Skeleton className="h-48 w-full" />
				) : results.items.length === 0 ? (
					<Card>
						<EmptyState
							icon={<Lightbulb size={28} />}
							title={t(filter === "all" ? "ideas.emptyTitle" : "ideas.noneHere")}
							body={t("ideas.emptyBody")}
						/>
					</Card>
				) : (
					<ul className="flex flex-col gap-3">
						{results.items
							.filter((idea) => !undo.isHidden(`idea:${guildId}:${idea.id}`))
							.map((idea) => (
								<IdeaItem
									key={idea.id}
									idea={idea}
									busy={busy}
									error={decide.variables?.ideaId === idea.id ? decide.error : null}
									onDecide={(decision) => {
										decide.mutate({ ideaId: idea.id, decision });
									}}
									onRemove={() => {
										undo.schedule({
											key: `idea:${guildId}:${idea.id}`,
											label: t("undo.idea", { number: idea.number }),
											commit: () => remove.mutateAsync({ ideaId: idea.id }),
										});
									}}
								/>
							))}
					</ul>
				)}

				{list.data !== undefined && (
					<Pager
						page={list.data.page}
						pages={pageCount(list.data.total, list.data.perPage)}
						onChange={(next) => {
							showIdeas({ page: next });
						}}
					/>
				)}
			</section>
		</>
	);
}
