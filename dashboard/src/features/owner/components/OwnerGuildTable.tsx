import { type OwnerGuildFilter, type OwnerGuildRow, type OwnerGuildSort } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Avatar, Badge, CELL, CELL_NUM, DataTable, LARGE_ONLY, TH, TH_NUM, WIDE_ONLY } from "@/components/primitives";
import { featureLabel } from "@/features/guild-overview/featureStatus.labels";
import { countOrDash, serverButtonId } from "@/features/owner/owner.utils";
import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/datetime";
import { formatNumber, NO_FIGURE } from "@/lib/intl";

type Figure = "joined" | "commands" | "dashboard";

const SORT_FIGURES: Partial<Record<OwnerGuildSort, Figure>> = {
	newest: "joined",
	oldest: "joined",
	commands: "commands",
	quietest: "commands",
	dashboard: "dashboard",
};

export function OwnerGuildTable({
	guilds,
	sort = "members",
	filter = "all",
	empty,
	selected,
	onSelect,
}: {
	guilds: OwnerGuildRow[];
	sort?: OwnerGuildSort;
	filter?: OwnerGuildFilter;
	empty: string;
	selected?: string | null;
	onSelect?: (guildId: string) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	// Beside the name a small screen has room for one figure, the one the list is ordered by.
	const figure = SORT_FIGURES[sort] ?? (filter === "inactive" ? "joined" : "members");
	const shown = (column: Figure): string | false => column !== figure && LARGE_ONLY;
	const members = figure !== "members" && WIDE_ONLY;

	return (
		<DataTable
			caption={t("owner.guildTableCaption")}
			head={
				<>
					<th scope="col" className={TH}>
						{t("owner.server")}
					</th>
					<th scope="col" className={cn(TH_NUM, members)}>
						{t("owner.members")}
					</th>
					<th scope="col" className={cn(TH_NUM, "w-28 sm:w-36", shown("joined"))}>
						{t("owner.joined")}
					</th>
					<th scope="col" className={cn(TH_NUM, shown("commands"))}>
						{t("owner.commands30d")}
					</th>
					<th scope="col" className={cn(TH_NUM, shown("dashboard"))}>
						{t("owner.dashboard30d")}
					</th>
					{/* Which features are on is the least urgent column, so it is the one a phone loses. */}
					<th scope="col" className={cn(TH, WIDE_ONLY)}>
						{t("owner.configured")}
					</th>
				</>
			}
		>
			{guilds.length === 0 && (
				<tr>
					<td colSpan={2} className={cn(CELL, "text-muted-foreground")}>
						{empty}
					</td>
				</tr>
			)}
			{guilds.map((guild) => (
				<tr
					key={guild.id}
					className={cn("transition-colors duration-150", selected === guild.id ? "bg-muted/60" : "hover:bg-muted/40")}
				>
					<td className={CELL}>
						{onSelect === undefined ? (
							<span className="flex min-w-0 items-center gap-2">
								<Avatar name={guild.name} url={guild.iconUrl} size={24} seed={guild.id} />
								<span className="min-w-0 truncate" title={guild.name}>
									{guild.name}
								</span>
							</span>
						) : (
							<button
								type="button"
								id={serverButtonId(guild.id)}
								aria-pressed={selected === guild.id}
								onClick={() => {
									onSelect(guild.id);
								}}
								className="hover:text-accent flex w-full min-w-0 items-center gap-2 text-left transition-colors duration-150"
							>
								<Avatar name={guild.name} url={guild.iconUrl} size={24} seed={guild.id} />
								<span className="min-w-0 truncate" title={guild.name}>
									{guild.name}
								</span>
							</button>
						)}
					</td>
					<td className={cn(CELL_NUM, members)}>{formatNumber(guild.memberCount)}</td>
					<td className={cn(CELL_NUM, "font-sans whitespace-nowrap", shown("joined"))}>
						{guild.joinedAt === null ? NO_FIGURE : shortDate(guild.joinedAt)}
					</td>
					<td className={cn(CELL_NUM, shown("commands"))}>{countOrDash(guild.commands)}</td>
					<td className={cn(CELL_NUM, shown("dashboard"))}>{countOrDash(guild.dashboardViews)}</td>
					<td className={cn(CELL, WIDE_ONLY)}>
						{guild.configured.length === 0 ? (
							<Badge tone="warning">{t("owner.nothingSetUp")}</Badge>
						) : (
							<span className="flex flex-wrap gap-1">
								{guild.configured.map((feature) => (
									<Badge key={feature}>{featureLabel(feature, feature, t)}</Badge>
								))}
							</span>
						)}
					</td>
				</tr>
			))}
		</DataTable>
	);
}
