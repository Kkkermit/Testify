import {
	type AuditGroup,
	auditEventsIn,
	type AuditLogDraft,
	auditRouteOf,
	type AuditScope,
	type ChannelSummary,
	withAuditRoute,
} from "@testify/shared";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChannelPicker, RowLayout } from "@/components/form";
import { ROW_GRID, ROW_LABEL } from "@/components/form/rowLayout";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { EVENT_LABELS, GROUP_LABELS } from "@/features/audit-log/auditLog.labels";
import { groupState, inheritedLabel, setGroup, toggleEvent } from "@/features/audit-log/auditLog.utils";
import { EventRow } from "@/features/audit-log/components/EventRow";
import { channelLabel } from "@/lib/channels";
import { cn } from "@/lib/cn";

export function EventGroup({
	group,
	draft,
	channels,
	problemWith,
	onChange,
}: {
	group: AuditGroup;
	draft: AuditLogDraft;
	channels: ChannelSummary[];
	problemWith: (scope: AuditScope) => ReactNode;
	onChange: (change: Partial<AuditLogDraft>) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const inGroup = auditEventsIn(group);
	const [open, setOpen] = useState(() => inGroup.some((event) => problemWith(event) !== undefined));
	const tick = useRef<HTMLInputElement>(null);
	const nameId = useId();
	const buttonId = useId();
	const listId = useId();

	const state = groupState(draft.events, group);
	const chosen = inGroup.filter((event) => draft.events.includes(event));
	const elsewhere = inGroup.filter(
		(event) =>
			auditRouteOf(draft.routes, event) !== null && (chosen.includes(event) || problemWith(event) !== undefined),
	);

	// `indeterminate` is a property, not an attribute, so React cannot set it from JSX.
	useEffect(() => {
		if (tick.current !== null) tick.current.indeterminate = state === "some";
	}, [state]);

	function route(scope: AuditScope, channelId: string | null): void {
		onChange({ routes: withAuditRoute(draft.routes, scope, channelId) });
	}

	return (
		<div role="group" aria-labelledby={nameId} className="flex flex-col gap-3">
			<div className={ROW_GRID}>
				<div className="flex flex-col items-start">
					<label className={cn(INLINE_TARGET, "cursor-pointer gap-2")}>
						<input
							ref={tick}
							type="checkbox"
							checked={state === "all"}
							onChange={(event) => {
								onChange({ events: setGroup(draft.events, group, event.target.checked) });
							}}
						/>
						<span id={nameId} className={ROW_LABEL}>
							{t(GROUP_LABELS[group])}
						</span>
					</label>
					<button
						id={buttonId}
						type="button"
						aria-labelledby={`${nameId} ${buttonId}`}
						aria-expanded={open}
						aria-controls={listId}
						onClick={() => {
							setOpen((was) => !was);
						}}
						className={cn(INLINE_TARGET, "text-accent hover:text-foreground ml-6 gap-1 text-xs tabular-nums")}
					>
						{t("auditLog.groupEvents", { on: chosen.length, total: inGroup.length })}
						<ChevronDown
							size={14}
							aria-hidden="true"
							className={cn("shrink-0 transition-transform duration-200 ease-out", open && "rotate-180")}
						/>
					</button>
				</div>

				<RowLayout.Provider value={false}>
					<div className="flex min-w-0 flex-col gap-2 md:max-w-md">
						<ChannelPicker
							label={t("auditLog.channelFor", { what: t(GROUP_LABELS[group]) })}
							hideLabel
							channels={channels}
							value={auditRouteOf(draft.routes, group)}
							noneLabel={inheritedLabel(t("auditLog.sameAsMain"), draft.channelId, channels, t)}
							problem={problemWith(group)}
							onChange={(channelId) => {
								route(group, channelId);
							}}
						/>

						{!open && elsewhere.length > 0 && (
							<ul className="text-muted-foreground flex flex-col gap-1 text-sm">
								{elsewhere.map((event) => (
									<li key={event} className="wrap-anywhere">
										{t("auditLog.eventElsewhere", {
											event: t(EVENT_LABELS[event].label),
											channel: channelLabel(channels, auditRouteOf(draft.routes, event), t),
										})}
										{problemWith(event)}
									</li>
								))}
							</ul>
						)}
					</div>
				</RowLayout.Provider>
			</div>

			<ul
				id={listId}
				hidden={!open}
				className="border-border rounded-field grid items-start gap-1 border p-1 lg:grid-cols-2 [&>*]:min-w-0"
			>
				{open &&
					inGroup.map((event) => (
						<EventRow
							key={event}
							event={event}
							draft={draft}
							channels={channels}
							problem={problemWith(event)}
							onToggle={() => {
								onChange({ events: toggleEvent(draft.events, event) });
							}}
							onChannel={(channelId) => {
								route(event, channelId);
							}}
						/>
					))}
			</ul>
		</div>
	);
}
