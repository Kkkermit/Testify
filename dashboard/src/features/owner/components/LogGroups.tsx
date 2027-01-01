import { LOG_LIMITS, type LogGroup, type LogLine } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { describe } from "@/app/ErrorState";
import { Warning } from "@/components/form";
import { Button, Skeleton } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { LOG_SUMMARY, LogItem, LogList, LogRow, SingleLine } from "@/features/owner/components/LogLines";
import { headline, readContext } from "@/features/owner/logs.utils";
import { type LogView, useLogGroup } from "@/features/owner/useOwner";
import { cn } from "@/lib/cn";

const errorsOf = (line: LogLine): string => readContext(line.context).errors.map(headline).join("\n");

/** How many of a group's lines an open one lists before it is asked for the rest. */
const NEWEST_SHOWN = 50;

export function LogGroups({ groups, view }: { groups: LogGroup[]; view: LogView }): React.JSX.Element {
	return (
		<LogList>
			{groups.map((group) => (
				<LogItem key={group.id} level={group.newest.level}>
					{group.count === 1 ? <SingleLine line={group.newest} /> : <RepeatedLine group={group} view={view} />}
				</LogItem>
			))}
		</LogList>
	);
}

function RepeatedLine({ group, view }: { group: LogGroup; view: LogView }): React.JSX.Element {
	const [open, setOpen] = useState(false);

	return (
		<details
			open={open}
			onToggle={(event) => {
				setOpen(event.currentTarget.open);
			}}
		>
			<summary className={LOG_SUMMARY}>
				<LogRow line={group.newest} context={readContext(group.newest.context)} group={group} opens />
			</summary>
			{open && <Occurrences group={group} view={view} />}
		</details>
	);
}

/** Each time a line was logged, newest first, with whatever its group's row does not already say. */
function Occurrences({ group, view }: { group: LogGroup; view: LogView }): React.JSX.Element {
	const { t } = useTranslation();
	const [all, setAll] = useState(false);
	const { data, error, isError, isFetching, refetch } = useLogGroup(
		view,
		group,
		all ? LOG_LIMITS.linesPerRun : NEWEST_SHOWN,
	);

	if (data === undefined) {
		return isError ? (
			<div className="flex flex-wrap items-center gap-3 pb-3 pl-4 font-sans">
				<Warning urgent>{describe(error, t).body}</Warning>
				<Button variant="secondary" onClick={() => void refetch()}>
					{t("common.retry")}
				</Button>
			</div>
		) : (
			<Skeleton className="mb-3 h-16 w-full" />
		);
	}

	// A paused row can outlast its lines, which make room for newer ones, so it keeps the one it already has.
	const lines = data.lines.length > 0 ? data.lines : [group.newest];
	const headed = errorsOf(group.newest);
	const above = {
		sentence: lines.every((line) => line.message === group.newest.message),
		errors: lines.every((line) => errorsOf(line) === headed),
	};

	return (
		<div className="border-border border-t pb-2">
			{data.matched > NEWEST_SHOWN && (
				<div className="flex flex-wrap items-center gap-x-3 pt-2 pl-4 font-sans">
					<p className="text-muted-foreground text-xs">
						{lines.length < data.matched
							? t("owner.logsNewest", { shown: lines.length, total: data.matched })
							: t("owner.logsAllShown", { total: data.matched })}
					</p>
					<button
						type="button"
						aria-busy={isFetching}
						className={cn(INLINE_TARGET, "text-accent hover:text-foreground text-xs font-medium")}
						onClick={() => {
							setAll(!all);
						}}
					>
						{all ? t("owner.logsShowNewest", { shown: NEWEST_SHOWN }) : t("owner.logsShowAll", { total: data.matched })}
					</button>
				</div>
			)}
			<LogList label={t("owner.logsEachTime")}>
				{lines.map((line) => (
					<li key={line.seq}>
						<SingleLine line={line} above={above} />
					</li>
				))}
			</LogList>
		</div>
	);
}
