import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Disclosure, PageHeader, Skeleton, Summary } from "@/components/primitives";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { AntiLinkSection } from "@/features/settings/sections/AntiLinkSection";
import { AutoRoleSection } from "@/features/settings/sections/AutoRoleSection";
import { CountingSection } from "@/features/settings/sections/CountingSection";
import { NicknameSection } from "@/features/settings/sections/NicknameSection";
import { PrefixSection } from "@/features/settings/sections/PrefixSection";
import { VerificationSection } from "@/features/settings/sections/VerificationSection";
import { VoiceStatsSection } from "@/features/settings/sections/VoiceStatsSection";
import { useSettings } from "@/features/settings/useSettings";
import { usePageTitle } from "@/hooks/usePageTitle";

export function SettingsPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const settings = useSettings(guildId);
	const channels = useChannels(guildId);
	const roles = useRoles(guildId);
	const overview = useGuildOverview(guildId);

	usePageTitle(t("settings.title"), overview.data?.name);

	if (settings.isPending || channels.isPending || roles.isPending) return <Skeleton className="h-96 w-full" />;
	if (settings.isLoadingError) return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
	if (channels.isLoadingError) return <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />;
	if (roles.isLoadingError) return <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />;

	const value = settings.data;
	const shared = { guildId, channels: channels.data };

	return (
		<>
			<PageHeader server={overview.data} title={t("settings.title")} subtitle={t("settings.subtitle")} />

			<Summary>
				{value.prefix.enabled
					? t("settings.summaryPrefix", { prefix: value.prefix.prefix })
					: t("settings.summarySlashOnly")}
			</Summary>

			<Disclosure label={t("settings.groupBot")}>
				<Group>
					<PrefixSection guildId={guildId} value={value.prefix} />
					<NicknameSection guildId={guildId} />
				</Group>
			</Disclosure>

			<Disclosure label={t("settings.groupJoining")}>
				<Group>
					<AutoRoleSection guildId={guildId} value={value.autoRoles} roles={roles.data} />
					<VerificationSection {...shared} roles={roles.data} />
				</Group>
			</Disclosure>

			<Disclosure label={t("settings.groupModeration")}>
				<Group>
					<AntiLinkSection guildId={guildId} value={value.antiLink} />
				</Group>
			</Disclosure>

			<Disclosure label={t("settings.groupChannels")}>
				<Group>
					<VoiceStatsSection {...shared} value={value.voiceStats} />
					<CountingSection {...shared} value={value.counting} />
				</Group>
			</Disclosure>
		</>
	);
}

function Group({ children }: { children: ReactNode }): React.JSX.Element {
	return <div className="flex flex-col gap-4">{children}</div>;
}
