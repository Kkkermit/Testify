import { LEVEL_LIMITS, type XpBoostInput } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { SELECT, RoleChecklist, savingStateOf, Refusal } from "@/components/form";
import { DividedList } from "@/components/primitives";
import { TabPanel } from "@/features/levelling/components/TabPanel";
import { type TabProps } from "@/features/levelling/levelling.types";
import { multiplierChoices, roleNameOf, stillExists } from "@/features/levelling/levelling.utils";
import { useUpdateBoosts } from "@/features/levelling/useLevelling";
import { cn } from "@/lib/cn";

const DEFAULT_MULTIPLIER = 2;

export function BoostsTab({
	guildId,
	roles,
	boosts: saved,
}: Pick<TabProps, "guildId" | "roles"> & { boosts: XpBoostInput[] }): React.JSX.Element {
	const { t } = useTranslation();
	const update = useUpdateBoosts(guildId);
	const boosts = saved.filter((boost) => stillExists(boost.roleId, roles));

	return (
		<TabPanel description={t("levelling.boostsBody")} saving={savingStateOf(update.isPending, update.isSuccess)}>
			<RoleChecklist
				label={t("levelling.boostRoles")}
				roles={roles}
				value={boosts.map((boost) => boost.roleId)}
				max={LEVEL_LIMITS.maxBoosts}
				onChange={(roleIds) => {
					update.mutate(
						roleIds.map((roleId) => ({
							roleId,
							multiplier: boosts.find((boost) => boost.roleId === roleId)?.multiplier ?? DEFAULT_MULTIPLIER,
						})),
					);
				}}
			/>

			{boosts.length > 0 && (
				<div>
					<DividedList>
						{boosts.map((boost) => (
							<li key={boost.roleId} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
								<span className="min-w-0 grow basis-32 wrap-anywhere">{roleNameOf(roles, boost.roleId, t)}</span>
								<label className="ml-auto flex items-center gap-2">
									<span className="text-muted-foreground text-xs">{t("levelling.multiplier")}</span>
									<select
										aria-label={t("levelling.multiplierFor", { role: roleNameOf(roles, boost.roleId, t) })}
										value={boost.multiplier}
										onChange={(event) => {
											update.mutate(
												boosts.map((candidate) =>
													candidate.roleId === boost.roleId
														? { ...candidate, multiplier: Number(event.target.value) }
														: candidate,
												),
											);
										}}
										className={cn(SELECT, "min-h-0 w-auto py-1 pl-2")}
									>
										{multiplierChoices().map((value) => (
											<option key={value} value={value}>
												×{value}
											</option>
										))}
									</select>
								</label>
							</li>
						))}
					</DividedList>
				</div>
			)}

			<Refusal error={update.error} />
		</TabPanel>
	);
}
