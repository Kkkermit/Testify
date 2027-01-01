import {
	LOG_LEVELS,
	LOG_LEVEL_RANK,
	type LogFeed,
	type LogGroups as GroupedFeed,
	type LogRun,
	type ReportedLogLevel,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { Pause, Play, ScrollText, Trash2 } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { useUndo } from "@/app/undo";
import { SearchField, Warning } from "@/components/form";
import { Button, Card, EmptyState, type Segment, SegmentedControl, Skeleton } from "@/components/primitives";
import { LogGroups } from "@/features/owner/components/LogGroups";
import { LogLines } from "@/features/owner/components/LogLines";
import { LogRunList } from "@/features/owner/components/LogRunList";
import { RefreshLogs } from "@/features/owner/components/RefreshLogs";
import { type LogView, useDeleteLogs, useLogGroups, useLogRuns, useLogs } from "@/features/owner/useOwner";
import { useDebounced } from "@/hooks/useDebounced";
import { type TranslationKey } from "@/i18n";
import { dateAndTime } from "@/lib/datetime";

/** Written out, because engines disagree on whether `text-transform` changes an accessible name. */
const LEVELS: Record<ReportedLogLevel, { label: TranslationKey; hint: TranslationKey }> = {
	trace: { label: "owner.levelAll", hint: "owner.levelTrace" },
	debug: { label: "owner.levelDebugName", hint: "owner.levelDebug" },
	info: { label: "owner.levelInfoName", hint: "owner.levelInfo" },
	warn: { label: "owner.levelWarnName", hint: "owner.levelWarn" },
	error: { label: "owner.levelErrorName", hint: "owner.levelError" },
	fatal: { label: "owner.levelFatalName", hint: "owner.levelFatal" },
};

const keyOf = (run: string): string => `logs:${run}`;

export function LogsTab({
	run,
	level,
	search,
	grouped,
	paused,
	onRun,
	onLevel,
	onSearch,
	onGrouped,
	onPause,
}: {
	/** A past run's id, or null for the run going now. */
	run: string | null;
	level: ReportedLogLevel;
	search: string;
	/** Lines that say the same thing are shown once, with how often it was said. */
	grouped: boolean;
	paused: boolean;
	onRun: (run: string | null) => void;
	onLevel: (level: ReportedLogLevel) => void;
	onSearch: (search: string) => void;
	onGrouped: (grouped: boolean) => void;
	onPause: (paused: boolean) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const undo = useUndo();
	const remove = useDeleteLogs();
	const searched = useDebounced(search);
	const runs = useLogRuns(level, searched, paused);

	// Clearing the run going now empties it rather than taking it off the list.
	const listed = runs.data?.runs.filter((entry) => entry.current || !undo.isHidden(keyOf(entry.id)));
	const current = listed?.find((entry) => entry.current);
	// A past run that has since been deleted, or dropped by a seventh start, falls back to the run going now.
	const chosen =
		run === null || runs.isError
			? run
			: listed === undefined
				? undefined
				: listed.some((e) => e.id === run)
					? run
					: null;
	const view: LogView = { run: chosen ?? null, level, search: searched, paused };
	const lines = useLogs(view, chosen !== undefined && !grouped);
	const groups = useLogGroups(view, chosen !== undefined && grouped);
	const logs = grouped ? groups : lines;
	const past = chosen !== null && chosen !== undefined;
	const shownRun = listed?.find((entry) => (past ? entry.id === chosen : entry.current));

	const levelSegments: Segment<ReportedLogLevel>[] = LOG_LEVELS.map((value) => ({
		value,
		label: t(LEVELS[value].label),
		hint: t(LEVELS[value].hint),
	}));

	const viewSegments: Segment<"grouped" | "all">[] = [
		{ value: "grouped", label: t("owner.logsGrouped"), hint: t("owner.logsGroupedHint") },
		{ value: "all", label: t("owner.logsEvery"), hint: t("owner.logsEveryHint") },
	];

	function deleteShown(target: LogRun): void {
		if (!target.current) onRun(null);
		undo.schedule({
			key: keyOf(target.id),
			label: target.current ? t("undo.logsNow") : t("undo.logsPast", { time: dateAndTime(target.startedAt) }),
			commit: () => remove.mutateAsync(target.id),
		});
	}

	const cleared = current !== undefined && !past && undo.isHidden(keyOf(current.id));
	const feed = logs.data !== undefined && cleared ? emptied(logs.data) : logs.data;
	const failure = logs.isError ? logs.error : runs.isError ? runs.error : null;
	const refetch = () => Promise.all(chosen === undefined ? [runs.refetch()] : [runs.refetch(), logs.refetch()]);

	return (
		<div className="flex flex-col gap-4">
			<Card padding="compact" className="flex flex-col gap-3">
				{runs.isError && listed === undefined ? (
					<ErrorState as="h2" error={runs.error} onRetry={() => void runs.refetch()} />
				) : listed === undefined ? (
					<Skeleton className="h-40 w-full" />
				) : (
					<LogRunList
						runs={listed}
						kept={runs.data?.kept ?? 0}
						chosen={past ? chosen : null}
						searching={searched.trim() !== ""}
						onChoose={(entry) => {
							onRun(entry.current ? null : entry.id);
						}}
					/>
				)}
				{runs.data?.pastUnavailable === true && <Warning>{t("owner.runsUnavailable")}</Warning>}
			</Card>

			<Card padding="compact" className="flex flex-wrap items-center gap-3">
				<SearchField
					className="min-w-[min(13rem,100%)] flex-1"
					label={t("owner.searchLog")}
					placeholder={t("owner.searchLogPlaceholder")}
					value={search}
					onChange={onSearch}
				/>

				<SegmentedControl label={t("owner.minimumLevel")} segments={levelSegments} value={level} onChange={onLevel} />

				<SegmentedControl
					label={t("owner.logsRepeats")}
					segments={viewSegments}
					value={grouped ? "grouped" : "all"}
					onChange={(next) => {
						onGrouped(next === "grouped");
					}}
				/>

				<RefreshLogs refetch={refetch} failure={failure} readAt={logs.dataUpdatedAt}>
					{!past && (
						<Button
							variant="ghost"
							onClick={() => {
								onPause(!paused);
							}}
						>
							{paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
							{paused ? t("owner.logsResume") : t("owner.logsPause")}
						</Button>
					)}
					{shownRun !== undefined && (
						<Button
							variant="ghost"
							disabled={cleared}
							onClick={() => {
								deleteShown(shownRun);
							}}
						>
							<Trash2 size={15} aria-hidden="true" />
							{shownRun.current ? t("owner.logsClear") : t("owner.logsDelete")}
						</Button>
					)}
				</RefreshLogs>
			</Card>

			<p className="text-muted-foreground text-sm" aria-live="polite">
				{summarise(feed, past, paused, t)}
			</p>

			{!past && feed !== undefined && LOG_LEVEL_RANK[feed.loggerLevel] > LOG_LEVEL_RANK[level] && (
				<Warning>
					<Trans
						i18nKey="owner.levelFloor"
						values={{ level: `LOG_LEVEL=${feed.loggerLevel}` }}
						components={{ level: <span className="font-mono" /> }}
					/>
				</Warning>
			)}

			{/* An unreadable feed must not render as an empty one; lines already read stay, and the failure is said above. */}
			{logs.isError && feed === undefined ? (
				<ErrorState as="h2" error={logs.error} onRetry={() => void logs.refetch()} />
			) : (
				<Card padding="compact" aria-busy={logs.isPending}>
					{feed === undefined ? (
						<Skeleton className="h-64 w-full" />
					) : feed.matched === 0 ? (
						<EmptyState
							icon={<ScrollText size={20} />}
							title={t("owner.nothingLogged")}
							body={
								searched.trim() !== "" && !cleared
									? t("owner.nothingLoggedSearch")
									: past
										? t("owner.nothingLoggedPast")
										: t("owner.nothingLoggedBody")
							}
						/>
					) : "groups" in feed ? (
						<LogGroups key={feed.run} groups={feed.groups} view={{ ...view, run: feed.run }} />
					) : (
						<LogLines key={feed.run} lines={feed.lines} />
					)}
				</Card>
			)}

			<p className="text-muted-foreground text-xs">{t("owner.redactedNote")}</p>
		</div>
	);
}

type Feed = LogFeed | GroupedFeed;

/** What a cleared run reads as while its delete can still be undone. */
function emptied(feed: Feed): Feed {
	const nothing = { matched: 0, buffered: 0 };
	return "groups" in feed ? { ...feed, ...nothing, groups: [], grouped: 0 } : { ...feed, ...nothing, lines: [] };
}

function summarise(feed: Feed | undefined, past: boolean, paused: boolean, t: TFunction): string {
	if (feed === undefined) return t("owner.readingBuffer");

	const counts = t("owner.logsSummary", {
		shown:
			"groups" in feed
				? t("owner.showingGroups", { shown: feed.groups.length, grouped: feed.grouped, matched: feed.matched })
				: t("owner.showing", { shown: feed.lines.length, matched: feed.matched }),
		held: t("owner.held", { buffered: feed.buffered, capacity: feed.capacity }),
	});
	if (past) return counts;

	return [counts, paused ? t("owner.pausedFull") : t("owner.refreshing")].join(t("common.sentenceSeparator"));
}
