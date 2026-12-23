import { CASINO_GAMES } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { LeaveGuard } from "@/app/LeaveGuard";
import {
	Field,
	FIELD,
	fieldProblem,
	Refusal,
	RowActions,
	SavingIndicator,
	savingStateOf,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { Button, PageHeader, Skeleton, Summary } from "@/components/primitives";
import {
	draftOf,
	GAME_HINTS,
	GAME_LABELS,
	isDirty,
	type LimitsDraft,
	limitsOf,
	limitsProblem,
	openGames,
} from "@/features/casino/casino.utils";
import { useCasino, useSaveCasino } from "@/features/casino/useCasino";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useDraft } from "@/hooks/useDraft";
import { usePageTitle } from "@/hooks/usePageTitle";
import { cn } from "@/lib/cn";

export function CasinoPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const casino = useCasino(guildId);
	const overview = useGuildOverview(guildId);
	const save = useSaveCasino(guildId);

	usePageTitle(t("casino.title"), overview.data?.name);

	const settings = casino.data;
	const [draft, setDraft] = useDraft<LimitsDraft>(settings === undefined ? undefined : draftOf(settings));
	const [source, setSource] = useState<"state" | "games" | "limits">("state");

	if (casino.isLoadingError) return <ErrorState error={casino.error} onRetry={() => void casino.refetch()} />;
	if (settings === undefined || draft === undefined) return <Skeleton className="h-96 w-full" />;

	const problem = limitsProblem(draft, t);
	const limits = limitsOf(draft);
	const dirty = isDirty(draft, settings);
	const refusal = (from: typeof source): React.JSX.Element | null =>
		source === from ? <Refusal error={save.error} /> : null;

	return (
		<>
			<LeaveGuard when={dirty && !save.isPending} />
			<PageHeader
				server={overview.data}
				title={t("casino.title")}
				subtitle={t("casino.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>
				{settings.enabled
					? t("casino.stateOpen", { open: openGames(settings), total: CASINO_GAMES.length })
					: t("casino.stateClosed")}
			</Summary>

			<SettingRows>
				<Toggle
					label={t("casino.enable")}
					checked={settings.enabled}
					disabled={save.isPending}
					onChange={(enabled) => {
						setSource("state");
						save.mutate({ enabled });
					}}
				/>
				{refusal("state")}
			</SettingRows>

			<SettingRows
				title={t("casino.games")}
				description={settings.enabled ? t("casino.gamesBody") : t("casino.gamesClosed")}
			>
				{CASINO_GAMES.map((game) => (
					<Toggle
						key={game}
						label={t(GAME_LABELS[game])}
						hint={t(GAME_HINTS[game])}
						checked={settings.games[game]}
						disabled={!settings.enabled || save.isPending}
						onChange={(on) => {
							setSource("games");
							save.mutate({ games: { [game]: on } });
						}}
					/>
				))}
				{refusal("games")}
			</SettingRows>

			<SettingRows title={t("casino.limits")} description={t("casino.limitsBody")}>
				<Field label={t("casino.minBet")} hint={t("casino.minHint")} htmlFor="casino-min-bet">
					<input
						id="casino-min-bet"
						type="number"
						inputMode="numeric"
						min={1}
						value={draft.min}
						onChange={(event) => {
							setDraft({ ...draft, min: event.target.value });
						}}
						{...fieldProblem("casino-bet", problem !== null)}
						className={cn(FIELD, "max-w-48 tabular-nums")}
					/>
				</Field>
				<Field label={t("casino.maxBet")} hint={t("casino.maxHint")} htmlFor="casino-max-bet">
					<input
						id="casino-max-bet"
						type="number"
						inputMode="numeric"
						min={1}
						value={draft.max}
						placeholder={t("casino.noLimit")}
						{...fieldProblem("casino-bet", problem !== null)}
						onChange={(event) => {
							setDraft({ ...draft, max: event.target.value });
						}}
						className={cn(FIELD, "max-w-48 tabular-nums")}
					/>
				</Field>

				{problem !== null && <Warning id="casino-bet-problem">{problem}</Warning>}
				{refusal("limits")}

				<RowActions>
					<Button
						disabled={!dirty || limits === null || problem !== null || save.isPending}
						onClick={() => {
							if (limits === null) return;
							setSource("limits");
							save.mutate(limits);
						}}
					>
						{t("common.saveChanges")}
					</Button>
				</RowActions>
			</SettingRows>
		</>
	);
}
