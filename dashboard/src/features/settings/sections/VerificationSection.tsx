import { type ChannelSummary, type RoleSummary, VERIFY_LIMITS, verificationBlocked } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { LeaveGuard } from "@/app/LeaveGuard";
import {
	ChannelPicker,
	Field,
	FIELD,
	fieldProblem,
	holdsFocus,
	RowActions,
	savingStateOf,
	SELECT,
	Toggle,
	Warning,
} from "@/components/form";
import { Button } from "@/components/primitives";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useLacks } from "@/features/guild-overview/useLacks";
import { Section } from "@/features/settings/components/Section";
import { useSaveVerification, useVerification } from "@/features/settings/useVerification";
import { useDraft } from "@/hooks/useDraft";
import { cn } from "@/lib/cn";
import { markupWarning, sanitiseInput } from "@/lib/sanitise";

export function VerificationSection({
	guildId,
	channels,
	roles,
}: {
	guildId: string;
	channels: ChannelSummary[];
	roles: RoleSummary[];
}): React.JSX.Element {
	const { t } = useTranslation();
	const config = useVerification(guildId);
	const save = useSaveVerification(guildId);
	const mayGiveRoles = !useLacks(guildId)("ManageRoles");
	const [draft = "", setDraft] = useDraft(config.data?.message);

	const value = config.data;
	const blocked = value === undefined ? null : verificationBlocked(value);
	const markup = markupWarning(draft);
	const dirty = value !== undefined && draft.trim() !== value.message;
	const unsaved = dirty && markup === null && draft.trim() !== "" ? { message: sanitiseInput(draft) } : {};

	return (
		<Section
			title={t("settings.verifyTitle")}
			describes={t("settings.verifyBody")}
			saving={savingStateOf(save.isPending, save.isSuccess && !dirty)}
			failure={save.error}
		>
			{config.isLoadingError ? (
				<ErrorState as="h2" error={config.error} onRetry={() => void config.refetch()} />
			) : value === undefined ? (
				<p className="text-muted-foreground text-sm">{t("settings.verifyReading")}</p>
			) : (
				<>
					<Toggle
						label={t("settings.verifyOn")}
						hint={t("settings.verifyOnHint")}
						checked={value.enabled}
						disabled={!value.enabled && blocked !== null}
						onChange={(enabled) => {
							save.mutate(enabled ? { publish: true } : { enabled: false });
						}}
					/>

					<ChannelPicker
						label={t("settings.verifyIn")}
						hint={t("settings.verifyInHint")}
						channels={channels}
						value={value.channelId}
						allowNone={false}
						onChange={(channelId) => {
							save.mutate({ channelId });
						}}
					/>

					<Field label={t("settings.verifyRole")}>
						<select
							className={SELECT}
							value={value.roleId ?? ""}
							disabled={!mayGiveRoles}
							onChange={(event) => {
								save.mutate({ roleId: event.target.value === "" ? null : event.target.value });
							}}
						>
							<option value="">{t("settings.verifyNoRole")}</option>
							{roles.map((role) => (
								<option key={role.id} value={role.id} disabled={!role.assignableByBot}>
									{role.name}
									{role.assignableByBot ? "" : t("settings.cannotGiveThis")}
								</option>
							))}
						</select>
					</Field>
					{!mayGiveRoles && <NeedsPermission permission="ManageRoles" />}

					<LeaveGuard when={dirty && markup !== null} />
					<Field label={t("settings.verifyPanel")} htmlFor="verify-message">
						<textarea
							id="verify-message"
							rows={3}
							value={draft}
							maxLength={VERIFY_LIMITS.maxMessage}
							onChange={(event) => {
								setDraft(event.target.value);
							}}
							onBlur={() => {
								if ("message" in unsaved) save.mutate(unsaved);
							}}
							{...fieldProblem("verify-message", markup !== null)}
							className={cn(FIELD, "resize-y")}
						/>
						{markup !== null && <Warning id="verify-message-problem">{markup}</Warning>}
					</Field>

					{value.roleTooHigh && <Warning>{t("settings.roleTooHigh")}</Warning>}

					{blocked !== null && <Warning>{blocked}</Warning>}

					{blocked === null && (
						<RowActions>
							<Button
								disabled={markup !== null || save.isPending}
								onMouseDown={holdsFocus}
								onClick={() => {
									save.mutate({ ...unsaved, publish: true });
								}}
							>
								{value.posted ? t("settings.updatePanel") : t("settings.postPanel")}
							</Button>
							<p className="text-muted-foreground text-sm tabular-nums">
								{value.posted
									? t("settings.verifiedSoFar", { verified: value.verifiedCount })
									: t("settings.notPostedYet")}
							</p>
						</RowActions>
					)}
				</>
			)}
		</Section>
	);
}
