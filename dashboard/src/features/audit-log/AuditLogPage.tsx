import { AUDIT_EVENTS, AUDIT_GROUPS, type AuditLogDraft } from "@testify/shared";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { LeaveGuard } from "@/app/LeaveGuard";
import {
	ChannelPicker,
	Refusal,
	SavingIndicator,
	savingStateOf,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { Button, PageHeader, Skeleton, Summary } from "@/components/primitives";
import {
	type AuditPicker,
	auditSummary,
	carryEdits,
	channelWarning,
	draftFrom,
	patchFrom,
	pickedChannel,
	refusedPick,
} from "@/features/audit-log/auditLog.utils";
import { EventGroup } from "@/features/audit-log/components/EventGroup";
import { RefusedChannel } from "@/features/audit-log/components/RefusedChannel";
import { TestRow } from "@/features/audit-log/components/TestRow";
import { useAuditLog, useSaveAuditLog } from "@/features/audit-log/useAuditLog";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useChannels } from "@/features/levelling/useLevelling";
import { useDraft } from "@/hooks/useDraft";
import { usePageTitle } from "@/hooks/usePageTitle";

export function AuditLogPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const config = useAuditLog(guildId);
	const channels = useChannels(guildId);
	const overview = useGuildOverview(guildId);
	const save = useSaveAuditLog(guildId);

	usePageTitle(t("auditLog.title"), overview.data?.name);

	const [draft, setDraft] = useDraft(config.data === undefined ? undefined : draftFrom(config.data), carryEdits);

	if (config.isLoadingError) return <ErrorState error={config.error} onRetry={() => void config.refetch()} />;
	if (channels.isLoadingError) return <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />;
	if (config.isPending || draft === undefined || channels.isPending) return <Skeleton className="h-96 w-full" />;

	const saved = config.data;
	const patch = patchFrom(saved, draft);
	const complete = !draft.enabled || (draft.channelId !== null && draft.events.length > 0);
	const everything = draft.events.length === AUDIT_EVENTS.length;
	const refused = refusedPick(save.variables, save.error, channels.data, t);

	function edit(change: Partial<AuditLogDraft>): void {
		setDraft((current) => ({ ...current, ...change }));
	}

	const problemWith = (picker: AuditPicker): ReactNode => {
		const channelId = pickedChannel(draft, picker);
		if (channelId === null) return undefined;
		if (save.error !== null && refused?.picker === picker && refused.channelId === channelId) {
			return <RefusedChannel error={save.error} />;
		}

		const warning = channelWarning(channelId, saved.problems, channels.data, t);
		return warning === null ? undefined : <Warning>{warning}</Warning>;
	};

	return (
		<>
			<LeaveGuard when={patch !== null && !save.isPending} />
			<PageHeader
				server={overview.data}
				title={t("auditLog.title")}
				subtitle={t("auditLog.subtitle")}
				action={
					<div className="flex items-center gap-3">
						<span className="max-sm:order-last">
							<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess && patch === null)} />
						</span>
						{patch !== null && (
							<Button
								variant="ghost"
								onClick={() => {
									setDraft(draftFrom(saved));
									save.reset();
								}}
							>
								{t("common.discard")}
							</Button>
						)}
						<Button
							disabled={patch === null || !complete || save.isPending}
							onClick={() => {
								if (patch !== null) save.mutate(patch);
							}}
						>
							{t("common.saveChanges")}
						</Button>
					</div>
				}
			/>

			{refused === null && save.error !== null && (
				<div>
					<Refusal error={save.error} />
				</div>
			)}

			<Summary>{auditSummary(saved, channels.data, t)}</Summary>

			<SettingRows title={t("auditLog.whereTitle")} description={t("auditLog.whereBody")}>
				<Toggle
					label={t("auditLog.record")}
					hint={t("auditLog.recordHint")}
					checked={draft.enabled}
					onChange={(enabled) => {
						edit({ enabled });
					}}
				/>

				{draft.enabled && (
					<ChannelPicker
						label={t("auditLog.postTo")}
						hint={t("auditLog.postToHint")}
						channels={channels.data}
						value={draft.channelId}
						allowNone={false}
						problem={draft.channelId === null ? <Warning>{t("auditLog.pickChannel")}</Warning> : problemWith("main")}
						onChange={(channelId) => {
							edit({ channelId });
						}}
					/>
				)}

				{draft.enabled && (
					<TestRow
						// A result is about the settings it was sent with, so it goes once they are saved differently.
						key={JSON.stringify(draftFrom(saved))}
						guildId={guildId}
						channels={channels.data}
						unsaved={patch !== null}
					/>
				)}

				{draft.enabled && !saved.namesActor && (
					<div className="[&>*]:mt-0">
						<Warning>{t("auditLog.cannotNameActor", { permission: permissionLabel("ViewAuditLog", t) })}</Warning>
					</div>
				)}
			</SettingRows>

			{draft.enabled && (
				<SettingRows
					title={t("auditLog.whatTitle")}
					description={t("auditLog.whatBody")}
					action={
						<div className="flex flex-wrap items-center gap-x-2">
							<p className="text-muted-foreground text-sm whitespace-nowrap tabular-nums" aria-live="polite">
								{t("common.chosen", { count: draft.events.length, max: AUDIT_EVENTS.length })}
							</p>
							<Button
								variant="ghost"
								className="whitespace-nowrap"
								onClick={() => {
									edit({ events: everything ? [] : [...AUDIT_EVENTS] });
								}}
							>
								{everything ? t("auditLog.clearAll") : t("auditLog.selectAll")}
							</Button>
						</div>
					}
				>
					{AUDIT_GROUPS.map((group) => (
						<EventGroup
							key={group}
							group={group}
							draft={draft}
							channels={channels.data}
							problemWith={problemWith}
							onChange={edit}
						/>
					))}

					{draft.events.length === 0 && (
						<div className="[&>*]:mt-0">
							<Warning>{t("auditLog.pickEvent")}</Warning>
						</div>
					)}
					{everything && <p className="text-muted-foreground text-xs">{t("auditLog.allSelected")}</p>}
				</SettingRows>
			)}
		</>
	);
}
