import { LEVEL_LIMITS } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { CheckList, postableChannels, RoleChecklist, savingStateOf, Refusal } from "@/components/form";
import { TabPanel } from "@/features/levelling/components/TabPanel";
import { type TabProps } from "@/features/levelling/levelling.types";
import { stillExists } from "@/features/levelling/levelling.utils";
import { useUpdateIgnores } from "@/features/levelling/useLevelling";
import { seenChannels } from "@/lib/channels";

export function IgnoresTab({
	guildId,
	channels,
	roles,
	channelIds,
	roleIds,
}: TabProps & { channelIds: string[]; roleIds: string[] }): React.JSX.Element {
	const { t } = useTranslation();
	const update = useUpdateIgnores(guildId);
	const ignored = {
		channelIds: channelIds.filter((id) => stillExists(id, channels)),
		roleIds: roleIds.filter((id) => stillExists(id, roles)),
	};

	return (
		<TabPanel description={t("levelling.ignoresBody")} saving={savingStateOf(update.isPending, update.isSuccess)}>
			<CheckList
				label={t("levelling.ignoredChannels")}
				items={seenChannels(postableChannels(channels)).map((channel) => ({
					id: channel.id,
					label: `#${channel.name}`,
				}))}
				value={ignored.channelIds}
				max={LEVEL_LIMITS.maxIgnoredChannels}
				onChange={(ids) => {
					update.mutate({ ...ignored, channelIds: ids });
				}}
			/>

			<RoleChecklist
				label={t("levelling.ignoredRoles")}
				roles={roles}
				value={ignored.roleIds}
				max={LEVEL_LIMITS.maxIgnoredRoles}
				onChange={(next) => {
					update.mutate({ ...ignored, roleIds: next });
				}}
			/>

			<Refusal error={update.error} />
		</TabPanel>
	);
}
