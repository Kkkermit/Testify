import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Warning } from "@/components/form";
import { DividedList, HoverChevron, PageHeader, SectionHeading, Skeleton, Summary } from "@/components/primitives";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useRoles } from "@/features/levelling/useLevelling";
import { roleSummary, roleUseText, USE_SCREENS } from "@/features/roles/roles.utils";
import { useRoleUses } from "@/features/roles/useRoleUses";
import { usePageTitle } from "@/hooks/usePageTitle";

export function RolePage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "", roleId = "" } = useParams();
	const overview = useGuildOverview(guildId);
	const roles = useRoles(guildId);
	const uses = useRoleUses(guildId);

	const role = roles.data?.find((entry) => entry.id === roleId);
	const name = role?.name ?? t("roles.deletedRole");
	usePageTitle(name, overview.data?.name);

	if (roles.isError) return <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />;
	if (uses.isError) return <ErrorState error={uses.error} onRetry={() => void uses.refetch()} />;
	if (roles.data === undefined || uses.data === undefined) return <Skeleton className="h-96 w-full" />;

	const roleUses = uses.data.uses[roleId] ?? [];

	return (
		<>
			<PageHeader
				server={overview.data}
				title={name}
				back={{ to: `/guilds/${guildId}/roles`, label: t("roles.list") }}
			/>

			{/* A role already deleted cannot be stopped by deleting it, so it gets the warning instead of the sentence. */}
			{role === undefined && roleUses.length > 0 ? (
				<Warning>{t("roles.roleGone")}</Warning>
			) : (
				<Summary>{roleSummary(roleUses, t)}</Summary>
			)}

			{roleUses.length > 0 && (
				<section aria-labelledby="role-uses" className="flex flex-col gap-3">
					<SectionHeading as="h2" id="role-uses" count={roleUses.length}>
						{t("roles.uses")}
					</SectionHeading>
					<DividedList className="bg-card">
						{roleUses.map((use, index) => {
							const screen = USE_SCREENS[use.kind];
							return (
								<li key={`${use.kind}:${String(index)}`}>
									<Link
										to={`/guilds/${guildId}${screen.path}`}
										className="hover:bg-muted/60 group flex items-center gap-3 px-4 py-3 transition-colors duration-150"
									>
										<span className="min-w-0 flex-1">
											<span className="block font-medium break-words">{roleUseText(use, t)}</span>
											<span className="text-muted-foreground block text-sm">{t(screen.labelKey)}</span>
										</span>
										<HoverChevron />
									</Link>
								</li>
							);
						})}
					</DividedList>
				</section>
			)}
		</>
	);
}
