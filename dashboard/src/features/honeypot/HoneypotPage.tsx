import { HONEYPOT_CLEANUP_HOURS, HONEYPOT_LIMITS, type HoneypotPatch } from "@testify/shared";
import { Clock, Magnet } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	ChannelPicker,
	Field,
	postableChannels,
	Refusal,
	SavingIndicator,
	savingStateOf,
	SELECT,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { PageHeader, Skeleton, StatTile, Summary } from "@/components/primitives";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacks, useMayOpen } from "@/features/guild-overview/useLacks";
import { ExemptField } from "@/features/honeypot/components/ExemptField";
import { WarningPanel } from "@/features/honeypot/components/WarningPanel";
import { honeypotSummary } from "@/features/honeypot/honeypot.utils";
import { useHoneypot, usePostHoneypotWarning, useUpdateHoneypot } from "@/features/honeypot/useHoneypot";
import { useChannels } from "@/features/levelling/useLevelling";
import { ageText } from "@/features/raid-protection/raid.utils";
import { usePageTitle } from "@/hooks/usePageTitle";
import { channelLabel } from "@/lib/channels";
import { since } from "@/lib/datetime";
import { formatUnit } from "@/lib/intl";

const LINK = "text-accent underline underline-offset-2";

export function HoneypotPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const honeypot = useHoneypot(guildId);
	const channels = useChannels(guildId);
	const overview = useGuildOverview(guildId);
	const save = useUpdateHoneypot(guildId);
	const post = usePostHoneypotWarning(guildId);
	const blocked = useLacks(guildId)("BanMembers");
	const mayOpen = useMayOpen(guildId);

	usePageTitle(t("honeypot.title"), overview.data?.name);

	if (honeypot.isLoadingError) return <ErrorState error={honeypot.error} onRetry={() => void honeypot.refetch()} />;
	if (channels.isLoadingError) return <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />;
	if (honeypot.isPending || channels.isPending) return <Skeleton className="h-96 w-full" />;

	const settings = honeypot.data;
	const postable = postableChannels(channels.data);
	const channel = channelLabel(postable, settings.channelId, t);
	const channelGone = settings.channelId !== null && !postable.some((entry) => entry.id === settings.channelId);
	const hasChannel = settings.channelId !== null && !channelGone;
	const watching = settings.enabled && hasChannel;
	const stopped = !settings.canBan || !settings.isOpen || settings.usedBy !== null;
	const write = (patch: HoneypotPatch): void => {
		save.mutate(patch);
	};
	const refusalOf = (...fields: (keyof HoneypotPatch)[]): Error | null =>
		fields.some((field) => save.variables?.[field] !== undefined) ? save.error : null;

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("honeypot.title")}
				subtitle={t("honeypot.subtitle")}
				action={
					<SavingIndicator state={savingStateOf(save.isPending || post.isPending, save.isSuccess || post.isSuccess)} />
				}
			/>

			<Summary>{honeypotSummary(settings, channel, channelGone, t)}</Summary>
			<div className="flex flex-col empty:hidden">
				{!settings.canBan && (
					<Warning>{t("honeypot.cannotBan", { permission: permissionLabel("BanMembers", t) })}</Warning>
				)}
				{hasChannel && !settings.isOpen && (
					<Warning>
						{t("honeypot.closed", {
							channel,
							view: permissionLabel("ViewChannel", t),
							send: permissionLabel("SendMessages", t),
						})}
					</Warning>
				)}
				{!settings.canInvite && (
					<Warning>{t("honeypot.cannotInvite", { permission: permissionLabel("CreateInstantInvite", t) })}</Warning>
				)}
				{settings.catchHasNoPost && (
					<Warning>
						<Trans
							i18nKey="honeypot.catchNoPost"
							values={{ event: t("auditLog.honeypotCatch") }}
							components={{
								log: mayOpen("audit-log") ? <Link to={`/guilds/${guildId}/audit-log`} className={LINK} /> : <span />,
							}}
						/>
					</Warning>
				)}
			</div>

			{(settings.enabled || settings.caught > 0) && (
				<section aria-label={t("honeypot.caughtSection")} className="flex flex-col gap-2">
					<div className="grid gap-4 sm:grid-cols-2">
						<StatTile icon={Magnet} tint="text-hue-red" label={t("honeypot.caught")} value={settings.caught} />
						<StatTile
							icon={Clock}
							label={t("honeypot.lastCaught")}
							value={settings.lastCaughtAt === null ? t("honeypot.nobodyYet") : since(settings.lastCaughtAt)}
						/>
					</div>
					{settings.caught > 0 && mayOpen("cases") && (
						<p className="text-muted-foreground text-sm">
							<Trans
								i18nKey="honeypot.whoCaught"
								components={{
									cases: <Link to={`/guilds/${guildId}/cases`} className={LINK} />,
								}}
							/>
						</p>
					)}
				</section>
			)}

			{/* Whoever falls in is banned and let back in, so setting it asks what `/ban` asks. */}
			{blocked ? (
				<NeedsPermission permission="BanMembers" />
			) : (
				<>
					<SettingRows title={t("honeypot.trap")} description={t("honeypot.trapBody")}>
						<Toggle
							label={t("honeypot.enabled")}
							{...(hasChannel && stopped
								? {}
								: { hint: t(hasChannel ? "honeypot.enabledHint" : "honeypot.enabledHintNoChannel") })}
							checked={settings.enabled}
							disabled={save.isPending || (!settings.enabled && !hasChannel)}
							onChange={(enabled) => {
								write({ enabled });
							}}
						/>
						<Refusal error={refusalOf("enabled")} />
						<ChannelPicker
							label={t("honeypot.channel")}
							hint={t("honeypot.channelHint")}
							channels={postable}
							value={settings.channelId}
							noneLabel={t("honeypot.noChannel")}
							problem={
								watching && !settings.canPost ? (
									<Warning>
										{t("honeypot.cannotWarn", {
											channel,
											view: permissionLabel("ViewChannel", t),
											send: permissionLabel("SendMessages", t),
										})}
									</Warning>
								) : undefined
							}
							onChange={(channelId) => {
								write({ channelId });
							}}
						>
							<Refusal error={refusalOf("channelId")} />
						</ChannelPicker>
					</SettingRows>

					<SettingRows
						title={t("honeypot.rules")}
						description={t("honeypot.rulesBody", {
							time: formatUnit(HONEYPOT_LIMITS.inviteDays, "day", { display: "long" }),
						})}
					>
						<ExemptField
							value={settings.exemptPermission}
							onChange={(exemptPermission) => {
								write({ exemptPermission });
							}}
						/>
						<Field label={t("honeypot.cleanup")} hint={t("honeypot.cleanupHint")}>
							<select
								className={SELECT}
								value={settings.cleanupHours}
								onChange={(event) => {
									const chosen = Number(event.target.value);
									const cleanupHours = HONEYPOT_CLEANUP_HOURS.find((hours) => hours === chosen);
									if (cleanupHours !== undefined) write({ cleanupHours });
								}}
							>
								{HONEYPOT_CLEANUP_HOURS.map((hours) => (
									<option key={hours} value={hours}>
										{ageText(hours * 60)}
									</option>
								))}
							</select>
						</Field>
						<Refusal error={refusalOf("exemptPermission", "cleanupHours")} />
					</SettingRows>

					<WarningPanel
						settings={settings}
						channels={channels.data}
						watching={watching}
						posting={post.isPending}
						refusal={refusalOf("message") ?? post.error}
						onSave={(message) => save.mutateAsync({ message })}
						onPost={() => {
							post.mutate(undefined);
						}}
					/>
				</>
			)}
		</>
	);
}
