import { STICKY_LIMITS, type ChannelSummary, type StickyEntry, type StickyPut } from "@testify/shared";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Field, FIELD, fieldProblem, Refusal, Warning } from "@/components/form";
import { Button, cardClass } from "@/components/primitives";
import { CAP_RANGE, capAllowed } from "@/features/sticky/sticky.utils";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { channelLabel } from "@/lib/channels";
import { cn } from "@/lib/cn";
import { markupWarning, textChanged } from "@/lib/sanitise";

export function StickyRow({
	entry,
	channels,
	saving,
	failure,
	onSave,
	onRemove,
}: {
	entry: StickyEntry;
	channels: ChannelSummary[];
	saving: boolean;
	failure: Error | null;
	onSave: (next: StickyPut) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [message, setMessage] = useState(entry.message);
	const [cap, setCap] = useState(entry.cap);

	useEffect(() => {
		setMessage(entry.message);
		setCap(entry.cap);
	}, [entry.message, entry.cap]);

	const name = channelLabel(channels, entry.channelId, t);
	const dirty = textChanged(message, entry.message) || cap !== entry.cap;
	const box = useFocusAcross(dirty, { onTouch: false });
	const blocked = markupWarning(message);

	return (
		<li ref={box} className={cardClass("compact", "flex flex-col gap-3")}>
			<LeaveGuard when={dirty && !saving} />
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h3 className="min-w-0 text-sm font-medium wrap-anywhere">
					{channelLabel(channels, entry.channelId, t, "title")}
				</h3>
				<span className="text-muted-foreground text-xs tabular-nums">
					{t("sticky.sinceLast", { done: entry.count, cap: entry.cap })}
				</span>
			</div>

			<Field label={t("sticky.message")} htmlFor={`sticky-${entry.channelId}`}>
				<textarea
					id={`sticky-${entry.channelId}`}
					rows={2}
					value={message}
					maxLength={STICKY_LIMITS.maxMessage}
					onChange={(event) => {
						setMessage(event.target.value);
					}}
					{...fieldProblem(`sticky-${entry.channelId}`, blocked !== null)}
					className={cn(FIELD, "resize-y")}
				/>
				{blocked !== null && <Warning id={`sticky-${entry.channelId}-problem`}>{blocked}</Warning>}
			</Field>

			<div className="flex flex-wrap items-end gap-3">
				<Field label={t("sticky.repostAfter")} htmlFor={`cap-${entry.channelId}`} className="w-28">
					<input
						id={`cap-${entry.channelId}`}
						type="number"
						inputMode="numeric"
						{...CAP_RANGE}
						value={cap}
						onChange={(event) => {
							setCap(Number(event.target.value));
						}}
						{...fieldProblem(`cap-${entry.channelId}`, !capAllowed(cap))}
						className={FIELD}
					/>
				</Field>

				{dirty && (
					<Button
						disabled={saving || blocked !== null || !capAllowed(cap) || message.trim() === ""}
						onClick={() => {
							onSave({ channelId: entry.channelId, message, cap });
						}}
					>
						{t("common.save")}
					</Button>
				)}

				<Button
					variant="ghost"
					aria-label={t("sticky.removeIn", { channel: name })}
					onClick={onRemove}
					disabled={saving}
					className="ml-auto"
				>
					<Trash2 size={16} aria-hidden="true" />
				</Button>
			</div>

			{!capAllowed(cap) && <Warning id={`cap-${entry.channelId}-problem`}>{t("raid.outOfRange", CAP_RANGE)}</Warning>}
			{!entry.canSend && <Warning>{t("sticky.cannotPost", { channel: name })}</Warning>}
			<Refusal error={failure} />
		</li>
	);
}
