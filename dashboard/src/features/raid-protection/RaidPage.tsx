import { RAID_LIMITS, raidHasWork, type RaidPatch } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	ChannelPicker,
	FIELD,
	Field,
	fieldProblem,
	postableChannels,
	Refusal,
	SavingIndicator,
	savingStateOf,
	SELECT,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { PageHeader, Skeleton, Summary } from "@/components/primitives";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacks } from "@/features/guild-overview/useLacks";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { AgeField } from "@/features/raid-protection/components/AgeField";
import { numberIn, raidSummary } from "@/features/raid-protection/raid.utils";
import { useRaid, useUpdateRaid } from "@/features/raid-protection/useRaid";
import { usePageTitle } from "@/hooks/usePageTitle";
import { channelLabel } from "@/lib/channels";
import { cn } from "@/lib/cn";

export function RaidPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const raid = useRaid(guildId);
	const channels = useChannels(guildId);
	const roles = useRoles(guildId);
	const overview = useGuildOverview(guildId);
	const save = useUpdateRaid(guildId);
	const blocked = useLacks(guildId)("ModerateMembers");

	usePageTitle(t("raid.title"), overview.data?.name);

	if (raid.isLoadingError) return <ErrorState error={raid.error} onRetry={() => void raid.refetch()} />;
	if (channels.isLoadingError) return <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />;
	if (roles.isLoadingError) return <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />;
	if (raid.isPending || channels.isPending || roles.isPending) return <Skeleton className="h-96 w-full" />;

	const settings = raid.data;
	const postable = postableChannels(channels.data);
	const channel = channelLabel(postable, settings.alertChannelId, t);
	const pingable = roles.data.filter((role) => role.id !== guildId && !role.managed);
	const write = (patch: RaidPatch): void => {
		save.mutate(patch);
	};
	const refusalOf = (...fields: (keyof RaidPatch)[]): Error | null =>
		fields.some((field) => save.variables?.[field] !== undefined) ? save.error : null;

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("raid.title")}
				subtitle={t("raid.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>{raidSummary(settings, channel, t)}</Summary>

			{/* A hold is a timeout, so changing it asks what `/mute` asks; what is set stays readable above. */}
			{blocked ? (
				<NeedsPermission permission="ModerateMembers" />
			) : (
				<>
					<SettingRows description={t("raid.neverKicks")}>
						<Toggle
							label={t("raid.enabled")}
							hint={raidHasWork(settings) ? t("raid.enabledHint") : t("raid.enabledHintNothing")}
							checked={settings.enabled}
							disabled={save.isPending || (!settings.enabled && !raidHasWork(settings))}
							onChange={(enabled) => {
								write({ enabled });
							}}
						/>
						<Refusal error={refusalOf("enabled")} />
					</SettingRows>

					<SettingRows title={t("raid.hold")} description={t("raid.holdBody")}>
						<AgeField
							key={`age-${String(settings.minAccountAgeMinutes)}`}
							stored={settings.minAccountAgeMinutes}
							onSave={(minAccountAgeMinutes) => {
								write({ minAccountAgeMinutes });
							}}
						/>
						<Refusal error={refusalOf("minAccountAgeMinutes")} />
						{settings.minAccountAgeMinutes > 0 && !settings.canHold && <Warning>{t("raid.cannotHold")}</Warning>}
					</SettingRows>

					<SettingRows title={t("raid.alerts")} description={t("raid.alertsBody")}>
						<ChannelPicker
							label={t("raid.channel")}
							hint={t("raid.channelHint")}
							channels={postable}
							value={settings.alertChannelId}
							noneLabel={t("raid.noAlerts")}
							onChange={(alertChannelId) => {
								write({ alertChannelId });
							}}
						/>
						{postable.some(({ id }) => id === settings.alertChannelId) && !settings.canSend && (
							<Warning>{t("common.cannotPostIn", { channel })}</Warning>
						)}

						<Field label={t("raid.ping")} hint={t("raid.pingHint")}>
							<select
								className={SELECT}
								value={settings.pingRoleId ?? ""}
								disabled={settings.alertChannelId === null}
								onChange={(event) => {
									write({ pingRoleId: event.target.value === "" ? null : event.target.value });
								}}
							>
								<option value="">{t("raid.pingNobody")}</option>
								{pingable.map((role) => (
									<option key={role.id} value={role.id}>
										{role.name}
									</option>
								))}
							</select>
						</Field>
						{!settings.canPing && <Warning>{t("raid.cannotPing")}</Warning>}

						<NumberField
							key={`joins-${String(settings.spikeJoins)}`}
							id="raid-joins"
							label={t("raid.joins")}
							hint={t("raid.range", { min: RAID_LIMITS.minSpikeJoins, max: RAID_LIMITS.maxSpikeJoins })}
							stored={settings.spikeJoins}
							min={RAID_LIMITS.minSpikeJoins}
							max={RAID_LIMITS.maxSpikeJoins}
							onSave={(spikeJoins) => {
								write({ spikeJoins });
							}}
						/>
						<NumberField
							key={`minutes-${String(settings.spikeMinutes)}`}
							id="raid-minutes"
							label={t("raid.minutes")}
							hint={t("raid.range", { min: RAID_LIMITS.minSpikeMinutes, max: RAID_LIMITS.maxSpikeMinutes })}
							stored={settings.spikeMinutes}
							min={RAID_LIMITS.minSpikeMinutes}
							max={RAID_LIMITS.maxSpikeMinutes}
							onSave={(spikeMinutes) => {
								write({ spikeMinutes });
							}}
						/>
						<Refusal error={refusalOf("alertChannelId", "pingRoleId", "spikeJoins", "spikeMinutes")} />
					</SettingRows>
				</>
			)}

			<p className="text-muted-foreground text-sm">{t("raid.memory", { minutes: RAID_LIMITS.alertEveryMinutes })}</p>
		</>
	);
}

/** Keyed by the stored value, so a save that lands resets the box. */
function NumberField({
	id,
	label,
	hint,
	stored,
	min,
	max,
	onSave,
}: {
	id: string;
	label: string;
	hint: string;
	stored: number;
	min: number;
	max: number;
	onSave: (value: number) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [text, setText] = useState(String(stored));
	const value = numberIn(text, min, max);

	return (
		<Field label={label} htmlFor={id} hint={hint}>
			<input
				id={id}
				inputMode="numeric"
				value={text}
				{...fieldProblem(id, value === null)}
				onChange={(event) => {
					setText(event.target.value);
				}}
				onBlur={() => {
					if (value !== null && value !== stored) onSave(value);
				}}
				className={cn(FIELD, "max-w-40 font-mono tabular-nums")}
			/>
			{value === null && <Warning id={`${id}-problem`}>{t("raid.outOfRange", { min, max })}</Warning>}
		</Field>
	);
}
