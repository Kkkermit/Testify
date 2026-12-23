import { ACTIVITY_LIMITS, type ActivityEntry, type ActivityPage } from "@testify/shared";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { FIELD, LABEL, Toggle, Warning } from "@/components/form";
import { Badge, Button, Card, DividedList, Pager, Skeleton } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import {
	entryWhat,
	KIND_CHOICES,
	KIND_ICONS,
	KIND_LABELS,
	type KindChoice,
	OUTCOME_FILTERS,
	OUTCOME_LABELS,
	OUTCOME_TONES,
	type OutcomeFilter,
	placeLabel,
	refusalLabel,
	SURFACE_LABELS,
} from "@/features/owner/audit.utils";
import { formatMs } from "@/features/owner/owner.utils";
import { idFromLookup } from "@/features/owner/usage/runs.utils";
import { type ActivityFilters, useActivity } from "@/features/owner/useAudit";
import { cn } from "@/lib/cn";
import { dateAndTime } from "@/lib/datetime";
import { cursorAt, type CursorTrail, FIRST_CURSOR_PAGE, trailPages, turnTo } from "@/lib/paging";
import { currentData } from "@/lib/queries";

const LINK = cn(INLINE_TARGET, "hover:text-accent text-left hover:underline");

type Narrow = (change: Partial<Record<keyof ActivityFilters, string | null>>, serverName?: string) => void;

function narrowed(current: ActivityFilters, change: Partial<Record<keyof ActivityFilters, string | null>>) {
	const next: Record<string, string | undefined> = { ...current };
	for (const [key, value] of Object.entries(change)) {
		if (value === null || value === "") delete next[key];
		else next[key] = value;
	}
	return next as ActivityFilters;
}

/** The person and the server narrowed to stay in this component, so neither ever reaches the page's address. */
export function AuditActivity(): React.JSX.Element {
	const { t } = useTranslation();
	const [filters, setFilters] = useState<ActivityFilters>({});
	const [serverName, setServerName] = useState<string | null>(null);
	// A cursor belongs to one set of filters, so changing them starts again from the first page.
	const trailKey = JSON.stringify(filters);
	const [kept, setKept] = useState<{ key: string; trail: CursorTrail }>({ key: trailKey, trail: FIRST_CURSOR_PAGE });
	const trail = kept.key === trailKey ? kept.trail : FIRST_CURSOR_PAGE;
	const activity = useActivity(filters, cursorAt(trail));
	const answer = currentData(activity);
	const filtered = Object.keys(filters).length > 0;

	const narrow: Narrow = (change, name) => {
		setFilters((current) => narrowed(current, change));
		if (name !== undefined) setServerName(name);
	};

	return (
		<div className="flex flex-col gap-4">
			<p className="text-muted-foreground text-sm">{t("owner.audit.hint", { days: ACTIVITY_LIMITS.keepDays })}</p>
			<Filters filters={filters} serverName={serverName} onNarrow={narrow} />

			{activity.isError && answer === undefined ? (
				<ErrorState as="h2" error={activity.error} onRetry={() => void activity.refetch()} />
			) : answer === undefined ? (
				<Skeleton className="h-96 w-full" />
			) : (
				<EntryList page={answer} older={trail.at > 0} filtered={filtered} onNarrow={narrow} />
			)}
			<Pager
				{...trailPages(trail, answer)}
				label={t("owner.audit.pages")}
				onChange={(page) => {
					setKept({ key: trailKey, trail: turnTo(trail, page, answer) });
				}}
			/>
		</div>
	);
}

function Filters({
	filters,
	serverName,
	onNarrow,
}: {
	filters: ActivityFilters;
	serverName: string | null;
	onNarrow: Narrow;
}): React.JSX.Element {
	const { t } = useTranslation();
	const kindId = useId();
	const outcomeId = useId();
	const nameId = useId();
	const personId = useId();
	const [name, setName] = useState(filters.q ?? "");
	const [person, setPerson] = useState("");
	const [wrong, setWrong] = useState(false);

	return (
		<Card padding="compact" className="flex flex-col gap-4">
			<div className="grid items-end gap-4 sm:grid-cols-2">
				<div className="flex min-w-0 flex-col gap-1">
					<label htmlFor={kindId} className={LABEL}>
						{t("owner.audit.kind")}
					</label>
					<select
						id={kindId}
						className={FIELD}
						value={filters.kind ?? "all"}
						onChange={(event) => {
							const kind = event.target.value as KindChoice;
							onNarrow({ kind: kind === "all" ? null : kind });
						}}
					>
						{KIND_CHOICES.map((kind) => (
							<option key={kind} value={kind}>
								{t(KIND_LABELS[kind])}
							</option>
						))}
					</select>
				</div>

				<div className="flex min-w-0 flex-col gap-1">
					<label htmlFor={outcomeId} className={LABEL}>
						{t("owner.audit.outcome")}
					</label>
					<select
						id={outcomeId}
						className={FIELD}
						value={filters.outcome ?? "all"}
						onChange={(event) => {
							const outcome = event.target.value as OutcomeFilter;
							onNarrow({ outcome: outcome === "all" ? null : outcome });
						}}
					>
						{OUTCOME_FILTERS.map((outcome) => (
							<option key={outcome} value={outcome}>
								{t(OUTCOME_LABELS[outcome])}
							</option>
						))}
					</select>
				</div>

				<form
					className="flex min-w-0 flex-col gap-1"
					onSubmit={(event) => {
						event.preventDefault();
						onNarrow({ q: name.trim() });
					}}
				>
					<label htmlFor={nameId} className={LABEL}>
						{t("owner.audit.name")}
					</label>
					<div className="flex gap-2">
						<input
							id={nameId}
							type="search"
							className={cn(FIELD, "min-w-0 flex-1")}
							autoComplete="off"
							maxLength={100}
							placeholder={t("owner.audit.namePlaceholder")}
							value={name}
							onChange={(event) => {
								setName(event.target.value);
							}}
						/>
						<Button type="submit" variant="secondary">
							{t("owner.audit.search")}
						</Button>
					</div>
				</form>

				{/* No name and no action: the id is never submitted anywhere, so it can never land in an address. */}
				<form
					className="flex min-w-0 flex-col gap-1"
					onSubmit={(event) => {
						event.preventDefault();
						const userId = idFromLookup(person);
						setWrong(userId === null);
						if (userId !== null) onNarrow({ user: userId });
					}}
				>
					<label htmlFor={personId} className={LABEL}>
						{t("owner.audit.person")}
					</label>
					<div className="flex gap-2">
						<input
							id={personId}
							className={cn(FIELD, "min-w-0 flex-1 font-mono")}
							inputMode="numeric"
							autoComplete="off"
							placeholder={t("owner.audit.personPlaceholder")}
							value={person}
							onChange={(event) => {
								setPerson(event.target.value);
								setWrong(false);
							}}
						/>
						<Button type="submit" variant="secondary">
							{t("owner.audit.lookUp")}
						</Button>
					</div>
				</form>
			</div>

			<Toggle
				label={t("owner.audit.developerOnly")}
				hint={t("owner.audit.developerOnlyHint")}
				checked={filters.developer === "true"}
				onChange={(next) => {
					onNarrow({ developer: next ? "true" : null });
				}}
			/>

			{wrong && <Warning urgent>{t("owner.audit.notAnId")}</Warning>}

			{(filters.user !== undefined || filters.guild !== undefined) && (
				<ul className="flex flex-wrap gap-2" aria-label={t("owner.audit.narrowedBy")}>
					{filters.user !== undefined && (
						<Chip
							label={t("owner.audit.onlyPerson", { id: filters.user })}
							onClear={() => {
								setPerson("");
								onNarrow({ user: null });
							}}
						/>
					)}
					{filters.guild !== undefined && (
						<Chip
							label={t("owner.audit.onlyServer", { name: serverName ?? filters.guild })}
							onClear={() => {
								onNarrow({ guild: null });
							}}
						/>
					)}
				</ul>
			)}
		</Card>
	);
}

function Chip({ label, onClear }: { label: string; onClear: () => void }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<li className="border-border rounded-chip flex items-center gap-1 border py-0.5 pr-1 pl-2 text-sm">
			<span className="min-w-0 font-mono wrap-anywhere">{label}</span>
			<Button
				variant="ghost"
				className="size-7 p-0"
				aria-label={t("owner.audit.clear", { what: label })}
				onClick={onClear}
			>
				<X size={14} aria-hidden="true" />
			</Button>
		</li>
	);
}

function EntryList({
	page,
	older,
	filtered,
	onNarrow,
}: {
	page: ActivityPage;
	older: boolean;
	filtered: boolean;
	onNarrow: Narrow;
}): React.JSX.Element {
	const { t } = useTranslation();

	if (page.entries.length === 0) {
		const empty = older ? "owner.audit.noOlder" : filtered ? "owner.audit.noMatch" : "owner.audit.empty";
		return (
			<Card>
				<p className="text-muted-foreground text-sm">{t(empty)}</p>
			</Card>
		);
	}

	return (
		<DividedList aria-label={t("owner.audit.viewActivity")} className="bg-card">
			{page.entries.map((entry) => (
				<EntryItem key={entry.id} entry={entry} onNarrow={onNarrow} />
			))}
		</DividedList>
	);
}

function EntryItem({ entry, onNarrow }: { entry: ActivityEntry; onNarrow: Narrow }): React.JSX.Element {
	const { t } = useTranslation();
	const Icon = KIND_ICONS[entry.kind];
	const place = placeLabel(entry);
	const serverName = entry.guild?.name ?? entry.guild?.id ?? "";
	const reason = entry.reason === null ? null : refusalLabel(entry.reason);

	return (
		<li className="flex items-start gap-3 px-4 py-3 max-sm:flex-wrap">
			<span className="rounded-field bg-muted mt-0.5 flex size-8 shrink-0 items-center justify-center">
				<Icon size={16} aria-hidden="true" className="text-muted-foreground" />
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
					<button
						type="button"
						className={cn(LINK, "font-medium wrap-anywhere")}
						aria-label={t("owner.audit.onlyBy", { name: entry.actor.tag })}
						onClick={() => {
							onNarrow({ user: entry.actor.id });
						}}
					>
						{entry.actor.tag}
					</button>
					<span className="text-muted-foreground font-mono text-xs">{entry.actor.id}</span>
				</p>
				<p className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
					{entry.summary === null ? (
						<code className="font-mono wrap-anywhere">{entryWhat(entry)}</code>
					) : (
						<span className="wrap-anywhere">{entry.summary}</span>
					)}
					{entry.surface !== null && (
						<span className="text-muted-foreground text-xs">{t(SURFACE_LABELS[entry.surface])}</span>
					)}
					<span className="text-muted-foreground" aria-hidden="true">
						·
					</span>
					{place === null ? (
						<button
							type="button"
							className={cn(LINK, "wrap-anywhere")}
							aria-label={t("owner.audit.onlyIn", { name: serverName })}
							onClick={() => {
								onNarrow({ guild: entry.guild?.id ?? null }, serverName);
							}}
						>
							{serverName}
						</button>
					) : (
						<span className="text-muted-foreground">{t(place)}</span>
					)}
				</p>
				<p className="text-muted-foreground text-xs tabular-nums">
					<time dateTime={entry.at}>{dateAndTime(entry.at)}</time>
					{entry.durationMs !== null && <> · {t("owner.audit.took", { time: formatMs(entry.durationMs) })}</>}
					{entry.reason !== null && <> · {reason === null ? entry.reason : t(reason)}</>}
				</p>
				{entry.options.length > 0 && <Sent entry={entry} />}
			</div>
			<div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:pl-11 sm:flex-col sm:items-end sm:gap-1">
				<Badge tone={OUTCOME_TONES[entry.outcome]}>{t(OUTCOME_LABELS[entry.outcome])}</Badge>
				{entry.developer && <Badge tone="warning">{t("owner.audit.ownerOnly")}</Badge>}
				{entry.developer && entry.reason === "owner_only" && (
					<Link to={`/owner?tab=blacklist&block=${entry.actor.id}`} className={cn(LINK, "text-xs")}>
						{t("owner.audit.blacklist")}
					</Link>
				)}
			</div>
		</li>
	);
}

/** What a command was given, folded away so a long `/eval` does not push the rest of the page down. */
function Sent({ entry }: { entry: ActivityEntry }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<details className="group mt-1">
			<summary className={cn(LINK, "cursor-pointer text-xs")}>
				{t("owner.audit.whatWasSent", { number: entry.options.length })}
			</summary>
			<dl className="mt-2 flex flex-col gap-2">
				{entry.options.map((option) => (
					<div key={option.name} className="flex min-w-0 flex-col gap-1">
						<dt className="text-muted-foreground font-mono text-xs">{option.name}</dt>
						<dd className="min-w-0">
							{option.value === null ? (
								<span className="text-muted-foreground text-xs italic">{t("owner.audit.notLogged")}</span>
							) : (
								// Focusable, so a keyboard can scroll a long one; Safari moves no focus into a scroller.
								<pre
									tabIndex={0}
									aria-label={option.name}
									className="bg-muted rounded-field max-h-64 overflow-auto p-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere"
								>
									{option.value}
								</pre>
							)}
						</dd>
					</div>
				))}
			</dl>
		</details>
	);
}
