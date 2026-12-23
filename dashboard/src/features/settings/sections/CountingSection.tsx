import { type ChannelSummary, type CountingPatch, type CountingSetting } from "@testify/shared";
import { useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
	ChannelPicker,
	Field,
	FIELD,
	FieldGroup,
	fieldProblem,
	savesOnLeave,
	savingStateOf,
	Toggle,
	Warning,
} from "@/components/form";
import { Button } from "@/components/primitives";
import { Section } from "@/features/settings/components/Section";
import { countCapProblem, countProgress } from "@/features/settings/settings.utils";
import { useSaveSection } from "@/features/settings/useSettings";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";

export function CountingSection({
	guildId,
	value,
	channels,
}: {
	guildId: string;
	value: CountingSetting;
	channels: ChannelSummary[];
}): React.JSX.Element {
	const { t } = useTranslation();
	const save = useSaveSection<CountingPatch>(guildId, "counting");
	const [cap, setCap] = useState(String(value.maxCount));

	useEffect(() => {
		setCap(String(value.maxCount));
	}, [value.maxCount]);

	const problem = countCapProblem(cap, t);
	const dirty = cap !== String(value.maxCount);
	const box = useFocusAcross(dirty, { onTouch: false });

	function commit(): void {
		if (!dirty || problem !== null) return;
		save.mutate({ maxCount: Number(cap) });
	}

	return (
		<Section
			title={t("settings.countingTitle")}
			describes={t("settings.countingBody")}
			saving={savingStateOf(save.isPending, save.isSuccess && !dirty)}
			failure={save.error}
		>
			<Toggle
				label={t("settings.countingRun")}
				hint={t("settings.countingRunHint")}
				checked={value.enabled}
				onChange={(enabled) => {
					save.mutate({ enabled });
				}}
			/>

			<ChannelPicker
				label={t("settings.countingIn")}
				channels={channels}
				value={value.channelId}
				allowNone={false}
				onChange={(channelId) => {
					save.mutate({ channelId });
				}}
			/>

			<Field label={t("settings.countingUpTo")} htmlFor="counting-cap">
				<div ref={box} className="flex flex-wrap items-center gap-2" {...savesOnLeave(commit)}>
					<input
						id="counting-cap"
						{...fieldProblem("counting-cap", dirty && problem !== null)}
						inputMode="numeric"
						value={cap}
						disabled={!value.enabled}
						onChange={(event) => {
							setCap(event.target.value);
						}}
						className={cn(FIELD, "max-w-40 tabular-nums")}
					/>
					{dirty && problem === null && <Button onClick={commit}>{t("settings.countingSave")}</Button>}
				</div>
			</Field>

			{value.enabled && (
				<FieldGroup label={t("settings.countingSoFar")} named={false}>
					<div className="flex items-baseline justify-between gap-3">
						<p className="text-muted-foreground text-sm">
							<Trans
								i18nKey="settings.currentlyAt"
								values={{ count: formatNumber(value.count) }}
								components={{ count: <span className="text-foreground font-medium tabular-nums" /> }}
							/>
						</p>
						<Button
							variant="ghost"
							onClick={() => {
								save.mutate({ reset: true });
							}}
						>
							{t("settings.resetToZero")}
						</Button>
					</div>
					<div aria-hidden="true" className="bg-muted h-1.5 overflow-hidden rounded-full">
						<span
							className="bg-primary block h-full rounded-full transition-[width] duration-500"
							style={{ width: `${String(countProgress(value.count, value.maxCount))}%` }}
						/>
					</div>
				</FieldGroup>
			)}

			{dirty && problem !== null && <Warning id="counting-cap-problem">{problem}</Warning>}
		</Section>
	);
}
