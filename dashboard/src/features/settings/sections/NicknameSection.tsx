import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { NICKNAME_MAX, type GuildNickname, type NicknamePatch } from "@testify/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Field, FIELD, savingStateOf, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useLacks } from "@/features/guild-overview/useLacks";
import { Section } from "@/features/settings/components/Section";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { currentBotName } from "@/i18n";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { keys } from "@/lib/queries";
import { sanitiseInput, textChanged } from "@/lib/sanitise";

function useNickname(guildId: string): UseQueryResult<GuildNickname> {
	return useQuery({
		queryKey: keys.guild(guildId).nickname(),
		queryFn: () => api.get<GuildNickname>(`/guilds/${guildId}/settings/nickname`),
	});
}

/** Discord has no per-server avatar for bots, so the nickname is all a manager may change. */
export function NicknameSection({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const client = useQueryClient();
	const current = useNickname(guildId);
	const save = useMutation({
		mutationFn: (patch: NicknamePatch) => api.patch<GuildNickname>(`/guilds/${guildId}/settings/nickname`, patch),
		onSuccess: (next) => {
			client.setQueryData(keys.guild(guildId).nickname(), next);
		},
	});

	const [draft, setDraft] = useState("");

	useEffect(() => {
		setDraft(current.data?.nickname ?? "");
	}, [current.data?.nickname]);

	const blocked = useLacks(guildId)("ManageNicknames");
	const saved = current.data?.nickname ?? "";
	const allowed = (current.data?.canChange ?? false) && !blocked;
	const dirty = textChanged(draft, saved);
	const box = useFocusAcross(dirty, { onTouch: false });

	return (
		<Section
			title={t("settings.nickTitle")}
			describes={t("settings.nickBody")}
			saving={savingStateOf(save.isPending, save.isSuccess && !dirty)}
			failure={save.error}
		>
			<LeaveGuard when={dirty && allowed && !save.isPending} />
			{current.isLoadingError && <ErrorState as="h2" error={current.error} onRetry={() => void current.refetch()} />}
			<Field label={t("settings.nickLabel")} htmlFor="nickname">
				<div ref={box} className="flex flex-wrap items-center gap-2">
					<input
						id="nickname"
						value={draft}
						disabled={!allowed}
						maxLength={NICKNAME_MAX}
						placeholder={currentBotName()}
						onChange={(event) => {
							setDraft(event.target.value);
						}}
						className={cn(FIELD, "max-w-64")}
					/>
					{dirty && allowed && (
						<>
							<Button
								onClick={() => {
									save.mutate({ nickname: draft.trim() === "" ? null : sanitiseInput(draft) });
								}}
							>
								{t("settings.saveName")}
							</Button>
							<Button
								variant="ghost"
								onClick={() => {
									setDraft(saved);
								}}
							>
								{t("common.discard")}
							</Button>
						</>
					)}
				</div>
			</Field>

			{current.data?.canChange === false && <Warning>{t("settings.nickNeedsPermission")}</Warning>}
			{blocked && <NeedsPermission permission="ManageNicknames" />}
		</Section>
	);
}
