import {
	type ChannelSummary,
	scheduleContentBlocked,
	type ScheduledMessage,
	type ScheduledMessageInput,
	scheduleTimeBlocked,
} from "@testify/shared";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Warning } from "@/components/form";
import { Button, cardClass } from "@/components/primitives";
import { ScheduleFields, type ScheduleDraft } from "@/features/scheduled-messages/components/ScheduleFields";
import { fromLocalInput, REPEAT_LABELS, toLocalInput } from "@/features/scheduled-messages/scheduledMessages.utils";
import { useDraft } from "@/hooks/useDraft";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { channelLabel } from "@/lib/channels";
import { dateAndTime } from "@/lib/datetime";
import { problemText } from "@/lib/problemText";
import { markupWarning, textChanged } from "@/lib/sanitise";

function draftOf(entry: ScheduledMessage): ScheduleDraft {
	return {
		channelId: entry.channelId,
		message: entry.message,
		repeat: entry.repeat,
		localTime: toLocalInput(entry.nextAt),
	};
}

/** A repeating post that goes out while its words are being changed moves its time on and keeps the change. */
function carryEdits(draft: ScheduleDraft, was: ScheduleDraft, now: ScheduleDraft): ScheduleDraft {
	return {
		channelId: draft.channelId === was.channelId ? now.channelId : draft.channelId,
		message: draft.message === was.message ? now.message : draft.message,
		repeat: draft.repeat === was.repeat ? now.repeat : draft.repeat,
		localTime: draft.localTime === was.localTime ? now.localTime : draft.localTime,
	};
}

export function ScheduleRow({
	entry,
	channels,
	saving,
	failure,
	onSave,
	onRemove,
}: {
	entry: ScheduledMessage;
	channels: ChannelSummary[];
	saving: boolean;
	failure: string | null;
	onSave: (next: ScheduledMessageInput) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const saved = draftOf(entry);
	const [draft, setDraft] = useDraft(saved, carryEdits);
	const timeChanged = draft.localTime !== saved.localTime;
	const dirty =
		timeChanged ||
		draft.channelId !== saved.channelId ||
		textChanged(draft.message, saved.message) ||
		draft.repeat !== saved.repeat;
	const box = useFocusAcross(dirty, { quietly: true });
	// An unchanged time is sent back as it was stored, so a post already due can still have its words corrected.
	const nextAt = timeChanged ? fromLocalInput(draft.localTime) : new Date(entry.nextAt);
	const blocked =
		problemText(scheduleContentBlocked(draft), t) ??
		(timeChanged ? problemText(scheduleTimeBlocked(nextAt, new Date()), t) : null) ??
		markupWarning(draft.message);
	const channel = channelLabel(channels, entry.channelId, t);

	return (
		<li ref={box} className={cardClass("compact", "flex flex-col gap-3")}>
			<LeaveGuard when={dirty && !saving} />
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h3 className="min-w-0 text-sm font-medium wrap-anywhere">
					{t("scheduled.rowTitle", { channel, when: dateAndTime(entry.nextAt) })}
				</h3>
				<span className="text-muted-foreground text-xs">{t(REPEAT_LABELS[entry.repeat])}</span>
			</div>

			<ScheduleFields
				id={`schedule-${entry.id}`}
				when={t("scheduled.next")}
				value={draft}
				channels={channels}
				onChange={setDraft}
			/>

			<div className="flex flex-wrap items-center gap-3">
				{dirty && (
					<Button
						disabled={saving || blocked !== null || draft.channelId === null || nextAt === null}
						onClick={() => {
							if (draft.channelId === null || nextAt === null) return;
							onSave({
								channelId: draft.channelId,
								message: draft.message,
								repeat: draft.repeat,
								nextAt: timeChanged ? nextAt.toISOString() : entry.nextAt,
							});
						}}
					>
						{t("common.save")}
					</Button>
				)}
				<Button
					variant="ghost"
					aria-label={t("scheduled.removeIn", { channel })}
					onClick={onRemove}
					disabled={saving}
					className="ml-auto"
				>
					<Trash2 size={16} aria-hidden="true" />
				</Button>
			</div>

			{dirty && blocked !== null && <Warning>{blocked}</Warning>}
			{!entry.canSend && <Warning>{t("scheduled.cannotPost", { channel })}</Warning>}
			{failure !== null && <Warning urgent>{failure}</Warning>}
		</li>
	);
}
