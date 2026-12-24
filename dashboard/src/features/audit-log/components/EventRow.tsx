import {
	AUDIT_EVENT_GROUP,
	type AuditEvent,
	type AuditLogDraft,
	auditRouteOf,
	type ChannelSummary,
} from "@testify/shared";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChannelPicker, CHECK_ROW, RowLayout } from "@/components/form";
import { Button } from "@/components/primitives";
import { EVENT_LABELS, GROUP_LABELS } from "@/features/audit-log/auditLog.labels";
import { inheritedLabel } from "@/features/audit-log/auditLog.utils";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { cn } from "@/lib/cn";

/** An event's channel is asked for with a button, so eighteen pickers are not on the page at once. */
export function EventRow({
	event,
	draft,
	channels,
	problem,
	onToggle,
	onChannel,
}: {
	event: AuditEvent;
	draft: AuditLogDraft;
	channels: ChannelSummary[];
	problem: ReactNode;
	onToggle: () => void;
	onChannel: (channelId: string | null) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [asked, setAsked] = useState(false);
	const nameId = useId();
	const buttonId = useId();

	const look = EVENT_LABELS[event];
	const group = AUDIT_EVENT_GROUP[event];
	const recorded = draft.events.includes(event);
	const own = auditRouteOf(draft.routes, event);
	const picking = own !== null || (asked && recorded);
	const box = useFocusAcross(picking);

	return (
		<li className="flex flex-wrap items-center gap-x-1">
			<label className={cn(CHECK_ROW, "hover:bg-muted rounded-field min-w-0 grow basis-40 cursor-pointer")}>
				<input type="checkbox" checked={recorded} onChange={onToggle} />
				<span className="min-w-0">
					<span id={nameId} className="block font-medium">
						{t(look.label)}
					</span>
					<span className="text-muted-foreground block text-xs">{t(look.describes)}</span>
				</span>
			</label>

			<div ref={box} className={picking ? "basis-full pr-3 pb-3 pl-9" : "ml-auto"}>
				{picking ? (
					<RowLayout.Provider value={false}>
						<ChannelPicker
							label={t("auditLog.channelFor", { what: t(look.label) })}
							hideLabel
							channels={channels}
							value={own}
							noneLabel={inheritedLabel(
								t("auditLog.sameAsGroup", { group: t(GROUP_LABELS[group]) }),
								auditRouteOf(draft.routes, group) ?? draft.channelId,
								channels,
								t,
							)}
							problem={problem}
							onChange={(channelId) => {
								setAsked(true);
								onChannel(channelId);
							}}
						/>
					</RowLayout.Provider>
				) : (
					recorded && (
						<Button
							id={buttonId}
							variant="ghost"
							className="min-h-8 px-2 text-xs"
							aria-labelledby={`${buttonId} ${nameId}`}
							onClick={() => {
								setAsked(true);
							}}
						>
							{t("auditLog.ownChannel")}
						</Button>
					)
				)}
			</div>
		</li>
	);
}
