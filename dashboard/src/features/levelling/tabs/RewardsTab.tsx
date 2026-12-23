import { LEVEL_LIMITS, type LevelRewardInput } from "@testify/shared";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FIELD, fieldProblem, RowLayout, savingStateOf, SELECT, Warning, Refusal } from "@/components/form";
import { Button, DividedList } from "@/components/primitives";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useLacks } from "@/features/guild-overview/useLacks";
import { TabPanel } from "@/features/levelling/components/TabPanel";
import { type TabProps } from "@/features/levelling/levelling.types";
import { roleNameOf, stillExists } from "@/features/levelling/levelling.utils";
import { useUpdateRewards } from "@/features/levelling/useLevelling";
import { numberIn } from "@/features/raid-protection/raid.utils";

const LEVEL_RANGE = { min: 1, max: LEVEL_LIMITS.maxRewardLevel };

export function RewardsTab({
	guildId,
	roles,
	rewards,
}: Pick<TabProps, "guildId" | "roles"> & { rewards: LevelRewardInput[] }): React.JSX.Element {
	const { t } = useTranslation();
	const update = useUpdateRewards(guildId);
	const blocked = useLacks(guildId)("ManageRoles");
	const [typed, setTyped] = useState("5");
	const [roleId, setRoleId] = useState("");

	const kept = rewards.filter((reward) => stillExists(reward.roleId, roles));
	const assignable = roles.filter((role) => role.assignableByBot);
	const full = rewards.length >= LEVEL_LIMITS.maxRewards;
	const level = numberIn(typed, LEVEL_RANGE.min, LEVEL_RANGE.max);
	const taken = roleId !== "" && rewards.some((reward) => reward.level === level);

	return (
		<TabPanel
			description={t("levelling.rewardsBody", { used: rewards.length, max: LEVEL_LIMITS.maxRewards })}
			saving={savingStateOf(update.isPending, update.isSuccess)}
		>
			{rewards.length === 0 ? (
				<p className="text-muted-foreground text-sm">{t("levelling.noRewards")}</p>
			) : (
				<div>
					<DividedList>
						{rewards.map((reward) => (
							<li
								key={`${String(reward.level)}-${reward.roleId}`}
								className="hover:bg-muted/40 flex items-center gap-3 px-3 py-2 text-sm transition-colors duration-150"
							>
								<span className="bg-muted rounded-chip px-2 py-0.5 text-xs font-medium tabular-nums">
									{t("levelling.levelN", { level: reward.level })}
								</span>
								<span className="min-w-0 flex-1 wrap-anywhere">{roleNameOf(roles, reward.roleId, t)}</span>
								{!blocked && (
									<Button
										variant="ghost"
										aria-label={t("levelling.removeReward", { level: reward.level })}
										onClick={() => {
											update.mutate(kept.filter((candidate) => candidate.level !== reward.level));
										}}
									>
										<Trash2 size={16} aria-hidden="true" />
									</Button>
								)}
							</li>
						))}
					</DividedList>
				</div>
			)}

			{blocked ? (
				<NeedsPermission permission="ManageRoles" />
			) : (
				/* The new reward's two boxes and its button read as one line, so they keep the stacked field layout. */
				<RowLayout.Provider value={false}>
					<div className="flex flex-wrap items-end gap-3">
						<Field label={t("levelling.level")} className="w-24">
							<input
								type="number"
								inputMode="numeric"
								{...LEVEL_RANGE}
								value={typed}
								onChange={(event) => {
									setTyped(event.target.value);
								}}
								{...fieldProblem("reward-level", level === null || taken)}
								className={FIELD}
							/>
						</Field>
						<Field label={t("levelling.role")} className="min-w-[min(12rem,100%)] flex-1">
							<select
								value={roleId}
								onChange={(event) => {
									setRoleId(event.target.value);
								}}
								className={SELECT}
							>
								<option value="">{t("levelling.chooseRole")}</option>
								{assignable.map((role) => (
									<option key={role.id} value={role.id}>
										{role.name}
									</option>
								))}
							</select>
						</Field>
						<Button
							disabled={roleId === "" || level === null || full || taken}
							onClick={() => {
								if (level === null) return;
								update.mutate([...kept, { level, roleId }]);
								setRoleId("");
							}}
						>
							<Plus size={16} aria-hidden="true" /> {t("levelling.add")}
						</Button>
					</div>
				</RowLayout.Provider>
			)}

			{!blocked && full && <Warning>{t("levelling.rewardsFull")}</Warning>}
			{level === null && <Warning id="reward-level-problem">{t("raid.outOfRange", LEVEL_RANGE)}</Warning>}
			{taken && <Warning id="reward-level-problem">{t("levelling.levelTaken", { level })}</Warning>}
			{assignable.length < roles.length && <Warning>{t("levelling.hierarchyNote")}</Warning>}
			<Refusal error={update.error} />
		</TabPanel>
	);
}
