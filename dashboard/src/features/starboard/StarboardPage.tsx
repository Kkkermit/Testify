import { STARBOARD_LIMITS, type StarboardPatch } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	ChannelPicker,
	postableChannels,
	Refusal,
	SavingIndicator,
	savingStateOf,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { PageHeader, Skeleton, Summary } from "@/components/primitives";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useChannels } from "@/features/levelling/useLevelling";
import { SavedNumberField } from "@/features/raid-protection/components/SavedNumberField";
import { starboardSummary } from "@/features/starboard/starboard.utils";
import { useSaveStarboard, useStarboard } from "@/features/starboard/useStarboard";
import { usePageTitle } from "@/hooks/usePageTitle";
import { channelLabel } from "@/lib/channels";

export function StarboardPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const starboard = useStarboard(guildId);
	const channels = useChannels(guildId);
	const overview = useGuildOverview(guildId);
	const save = useSaveStarboard(guildId);

	usePageTitle(t("starboard.title"), overview.data?.name);

	if (starboard.isLoadingError) return <ErrorState error={starboard.error} onRetry={() => void starboard.refetch()} />;
	if (channels.isLoadingError) return <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />;
	if (starboard.isPending || channels.isPending) return <Skeleton className="h-96 w-full" />;

	const settings = starboard.data;
	const postable = postableChannels(channels.data);
	const channel = channelLabel(postable, settings.channelId, t);
	const write = (patch: StarboardPatch): void => {
		save.mutate(patch);
	};

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("starboard.title")}
				subtitle={t("starboard.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>{starboardSummary(settings, channel, t)}</Summary>
			{postable.some(({ id }) => id === settings.channelId) && !settings.canSend && (
				<Warning>{t("common.cannotPostIn", { channel })}</Warning>
			)}

			<SettingRows>
				<Toggle
					label={t("starboard.enabled")}
					hint={settings.channelId === null ? t("starboard.enabledHintNoChannel") : t("starboard.enabledHint")}
					checked={settings.enabled}
					disabled={save.isPending || (!settings.enabled && settings.channelId === null)}
					onChange={(enabled) => {
						write({ enabled });
					}}
				/>

				<ChannelPicker
					label={t("starboard.channel")}
					hint={t("starboard.channelHint")}
					channels={postable}
					value={settings.channelId}
					allowNone={false}
					onChange={(channelId) => {
						write({ channelId });
					}}
				/>

				<SavedNumberField
					id="starboard-threshold"
					label={t("starboard.threshold")}
					hint={t("starboard.thresholdHint", {
						min: STARBOARD_LIMITS.minThreshold,
						max: STARBOARD_LIMITS.maxThreshold,
					})}
					stored={settings.threshold}
					min={STARBOARD_LIMITS.minThreshold}
					max={STARBOARD_LIMITS.maxThreshold}
					onSave={(threshold) => {
						write({ threshold });
					}}
				/>

				<Toggle
					label={t("starboard.selfStar")}
					hint={t("starboard.selfStarHint")}
					checked={settings.selfStar}
					disabled={save.isPending}
					onChange={(selfStar) => {
						write({ selfStar });
					}}
				/>
			</SettingRows>

			<Refusal error={save.error} />

			<p className="text-muted-foreground text-sm">
				{t("starboard.posts", { count: settings.posts })} · {t("starboard.deleting")}
			</p>
		</>
	);
}
