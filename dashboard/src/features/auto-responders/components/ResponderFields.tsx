import { AUTO_RESPONDER_LIMITS, AUTO_RESPONDER_MATCHES, type AutoResponderInput } from "@testify/shared";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Field, FIELD, SELECT } from "@/components/form";
import { useRowLayout } from "@/components/form/rowLayout";
import { MATCH_LABELS } from "@/features/auto-responders/autoResponders.utils";
import { SendTest } from "@/features/test-post/SendTest";
import { PostPreview } from "@/features/welcome/components/PostPreview";
import { cn } from "@/lib/cn";
import { oneOf } from "@/lib/oneOf";

export function ResponderFields({
	id,
	value,
	onChange,
}: {
	id: string;
	value: AutoResponderInput;
	onChange: (next: AutoResponderInput) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const row = useRowLayout();

	return (
		<>
			<Pair row={row}>
				<Field label={t("autoResponders.trigger")} htmlFor={`${id}-trigger`} hint={t("autoResponders.triggerHint")}>
					<input
						id={`${id}-trigger`}
						type="text"
						value={value.trigger}
						maxLength={AUTO_RESPONDER_LIMITS.maxTrigger}
						onChange={(event) => {
							onChange({ ...value, trigger: event.target.value });
						}}
						className={FIELD}
					/>
				</Field>

				<Field label={t("autoResponders.match")} htmlFor={`${id}-match`}>
					<select
						id={`${id}-match`}
						value={value.match}
						onChange={(event) => {
							onChange({ ...value, match: oneOf(AUTO_RESPONDER_MATCHES, event.target.value, value.match) });
						}}
						className={SELECT}
					>
						{AUTO_RESPONDER_MATCHES.map((match) => (
							<option key={match} value={match}>
								{t(MATCH_LABELS[match])}
							</option>
						))}
					</select>
				</Field>
			</Pair>

			<Field label={t("autoResponders.reply")} htmlFor={`${id}-reply`}>
				<textarea
					id={`${id}-reply`}
					rows={2}
					value={value.reply}
					maxLength={AUTO_RESPONDER_LIMITS.maxReply}
					onChange={(event) => {
						onChange({ ...value, reply: event.target.value });
					}}
					className={cn(FIELD, "resize-y")}
				/>
				<span className="text-muted-foreground text-xs tabular-nums" aria-live="polite">
					{t("common.partOf", { part: value.reply.length, whole: AUTO_RESPONDER_LIMITS.maxReply })}
				</span>
				{row && (
					<>
						<PostPreview text={value.reply} empty={t("common.previewEmpty")} />
						<SendTest test={{ kind: "plain", message: value.reply }} />
					</>
				)}
			</Field>
		</>
	);
}

function Pair({ row, children }: { row: boolean; children: ReactNode }): React.JSX.Element {
	return row ? (
		<>{children}</>
	) : (
		<div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">{children}</div>
	);
}
