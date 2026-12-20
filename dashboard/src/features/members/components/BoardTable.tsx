import { type BoardPage } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar, Badge, CELL, CELL_NUM, DataTable, TH, TH_NUM, WIDE_ONLY } from "@/components/primitives";
import { columnsFor, opensMember } from "@/features/members/members.utils";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";

export function BoardTable({
	page,
	youId,
	guildId,
}: {
	page: BoardPage;
	youId: string | null;
	guildId: string;
}): React.JSX.Element {
	const { t } = useTranslation();
	const labels = columnsFor(page);

	return (
		<DataTable
			caption={t(page.scope === "global" ? "members.captionGlobal" : "members.captionServer", {
				board: t(labels.heading),
				page: page.page,
				pages: page.pages,
			})}
			head={
				<>
					<th scope="col" className={cn(TH_NUM, "w-12 sm:w-16")}>
						#
					</th>
					<th scope="col" className={TH}>
						{t("members.member")}
					</th>
					<th scope="col" className={TH_NUM}>
						{t(labels.primary)}
					</th>
					{/* The board is named after the primary figure, so on a phone that one stays and the extra goes. */}
					<th scope="col" className={cn(TH_NUM, WIDE_ONLY)}>
						{t(labels.secondary)}
					</th>
				</>
			}
		>
			{page.rows.map((row) => (
				<tr key={row.userId} className={cn(row.userId === youId && "bg-muted/60")}>
					<td className={CELL_NUM}>{formatNumber(row.rank)}</td>
					<th scope="row" className={cn(CELL, "text-left font-normal")}>
						{opensMember(page, row) ? (
							<Link
								to={`/guilds/${guildId}/members/${row.userId}`}
								className="hover:text-accent flex min-w-0 items-center gap-2 transition-colors duration-150"
							>
								<Who row={row} you={row.userId === youId} />
								{!row.inGuild && <Badge tone="warning">{t("members.left")}</Badge>}
							</Link>
						) : (
							<span className="flex min-w-0 items-center gap-2">
								<Who row={row} you={row.userId === youId} />
							</span>
						)}
					</th>
					<td className={CELL_NUM}>{formatNumber(row.primary)}</td>
					<td className={cn(CELL_NUM, WIDE_ONLY, "text-muted-foreground")}>{formatNumber(row.secondary)}</td>
				</tr>
			))}
		</DataTable>
	);
}

function Who({ row, you }: { row: BoardPage["rows"][number]; you: boolean }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<>
			<Avatar name={row.displayName} url={row.avatarUrl} size={24} seed={row.userId} />
			<span className="min-w-0 truncate" title={row.displayName}>
				{row.displayName}
			</span>
			{you && <Badge>{t("members.you")}</Badge>}
		</>
	);
}
