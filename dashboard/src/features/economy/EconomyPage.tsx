import { TUNING_LIMITS } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Refusal, SavingIndicator, savingStateOf, SettingRows, Toggle } from "@/components/form";
import { PageHeader, Skeleton, Summary } from "@/components/primitives";
import { RateSelect } from "@/features/economy/components/RateSelect";
import { ShopRolesSection } from "@/features/economy/components/ShopRolesSection";
import { useSaveTuning, useTuning } from "@/features/economy/useTuning";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { SavedNumberField } from "@/features/raid-protection/components/SavedNumberField";
import { usePageTitle } from "@/hooks/usePageTitle";
import { formatNumber, formatPercent } from "@/lib/intl";

export function EconomyPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const tuning = useTuning(guildId);
	const overview = useGuildOverview(guildId);
	const save = useSaveTuning(guildId);

	usePageTitle(t("economy.title"), overview.data?.name);

	if (tuning.isLoadingError) return <ErrorState error={tuning.error} onRetry={() => void tuning.refetch()} />;
	if (tuning.isPending) return <Skeleton className="h-72 w-full" />;

	const current = tuning.data;

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("economy.title")}
				subtitle={t("economy.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>
				{t("economy.summary", {
					rate: formatPercent(current.payRate, 100),
					wallet: formatNumber(current.startingWallet),
				})}
			</Summary>

			<SettingRows>
				<RateSelect
					id="pay-rate"
					label={t("economy.payRate")}
					hint={t("economy.payRateHint")}
					value={current.payRate}
					disabled={save.isPending}
					onChange={(payRate) => {
						save.mutate({ payRate });
					}}
				/>
				<SavedNumberField
					id="starting-wallet"
					label={t("economy.startingWallet")}
					hint={t("economy.startingWalletHint")}
					stored={current.startingWallet}
					min={0}
					max={TUNING_LIMITS.maxStartingWallet}
					onSave={(startingWallet) => {
						save.mutate({ startingWallet });
					}}
				/>
				<Toggle
					label={t("economy.robbing")}
					hint={t("economy.robbingHint")}
					checked={current.robbing}
					disabled={save.isPending}
					onChange={(robbing) => {
						save.mutate({ robbing });
					}}
				/>
			</SettingRows>
			<Refusal error={save.error} />

			<ShopRolesSection guildId={guildId} />
		</>
	);
}
