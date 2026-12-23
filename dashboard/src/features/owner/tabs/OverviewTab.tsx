import { OWNER_GUILD_SORTS, type OwnerStats } from "@testify/shared";
import { Clock, Cpu, Database, Server, Terminal, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { LABEL, MatchCount, SearchField, SELECT } from "@/components/form";
import { Card, SectionHeading, Pager, Skeleton, StatTile, TILE_ROW, TILE_SKELETON } from "@/components/primitives";
import { CountsUnavailable } from "@/features/owner/components/AnalyticsNotice";
import { GuildDetail } from "@/features/owner/components/GuildDetail";
import { OwnerGuildTable } from "@/features/owner/components/OwnerGuildTable";
import {
	guildFilterFrom,
	GUILD_SORT_LABELS,
	guildSortFrom,
	serverButtonId,
	snowflakeFrom,
} from "@/features/owner/owner.utils";
import { PER_PAGE, useOwnerGuilds, useOwnerStats } from "@/features/owner/useOwner";
import { useDebounced } from "@/hooks/useDebounced";
import { cn } from "@/lib/cn";
import { formatUptime } from "@/lib/datetime";
import { formatUnit } from "@/lib/intl";
import { pageCount, pageFrom } from "@/lib/paging";
import { currentData } from "@/lib/queries";

export function OverviewTab(): React.JSX.Element {
	const { t } = useTranslation();
	const [params, setParams] = useSearchParams();
	const page = pageFrom(params.get("page"));
	const sort = guildSortFrom(params.get("sort"));
	const filter = guildFilterFrom(params.get("filter"));
	const search = params.get("search") ?? "";
	const health = useOwnerStats();
	const guilds = useOwnerGuilds(page, sort, filter, useDebounced(search));
	const results = currentData(guilds);
	const countsProblem = results?.analytics ?? null;
	// Only an id the API would take is asked for, so an edited address cannot aim the request anywhere else.
	const selected = snowflakeFrom(params.get("server"));

	function emptyNote(): string {
		if (search.trim() !== "") return t("owner.noServersMatch");
		if (filter !== "inactive") return t("owner.noServers");
		return countsProblem === null ? t("owner.noInactive") : t("owner.inactiveUnknown");
	}

	// Merged rather than replaced, or paging drops `?tab=`.
	function put(changes: Record<string, string | null>, replace = false): void {
		setParams(
			(current) => {
				const merged = new URLSearchParams(current);
				for (const [key, value] of Object.entries(changes)) {
					if (value === null) merged.delete(key);
					else merged.set(key, value);
				}
				return merged;
			},
			{ replace },
		);
	}

	return (
		<div className="flex flex-col gap-6">
			{health.isError ? (
				<ErrorState as="h2" error={health.error} onRetry={() => void health.refetch()} />
			) : (
				<HealthTiles stats={health.data} />
			)}

			<section aria-labelledby="servers-heading" className="flex flex-col gap-3">
				<SectionHeading as="h2" id="servers-heading">
					{t("owner.servers")}
				</SectionHeading>

				{/* A new order or a new search starts again from the first page, which is where its answer is. */}
				<Card padding="compact" className="flex flex-wrap items-end gap-3">
					<SearchField
						className="min-w-[min(13rem,100%)] flex-1"
						label={t("owner.searchServers")}
						placeholder={t("owner.searchServersPlaceholder")}
						value={search}
						onChange={(next) => {
							put({ search: next === "" ? null : next, page: null }, true);
						}}
					/>
					<MatchCount query={search} count={results?.total} />
					<label className="flex w-full flex-col gap-1 sm:w-64">
						<span className={LABEL}>{t("owner.sortBy")}</span>
						<select
							className={SELECT}
							value={sort}
							onChange={(event) => {
								put({ sort: event.target.value, page: null });
							}}
						>
							{OWNER_GUILD_SORTS.map((option) => (
								<option key={option} value={option}>
									{t(GUILD_SORT_LABELS[option])}
								</option>
							))}
						</select>
					</label>
					<label className="flex w-full items-center gap-2 text-sm">
						<input
							type="checkbox"
							checked={filter === "inactive"}
							onChange={(event) => {
								put({ filter: event.target.checked ? "inactive" : null, page: null });
							}}
						/>
						{t("owner.onlyInactive")}
					</label>
				</Card>

				{selected !== null && (
					<GuildDetail
						guildId={selected}
						onClose={() => {
							put({ server: null });
							document.getElementById(serverButtonId(selected))?.focus();
						}}
					/>
				)}

				{countsProblem !== null && <CountsUnavailable problem={countsProblem} />}

				{guilds.isError ? (
					<ErrorState as="h2" error={guilds.error} onRetry={() => void guilds.refetch()} />
				) : results === undefined ? (
					<Skeleton className="h-64 w-full" />
				) : (
					<OwnerGuildTable
						guilds={results.items}
						sort={sort}
						filter={filter}
						empty={emptyNote()}
						selected={selected}
						onSelect={(guildId) => {
							put({ server: guildId });
						}}
					/>
				)}

				<Pager
					page={page}
					pages={pageCount(guilds.data?.total ?? 0, PER_PAGE)}
					label={t("owner.serverPages")}
					onChange={(next) => {
						put({ page: String(next) });
					}}
				/>
			</section>
		</div>
	);
}

function HealthTiles({ stats }: { stats: OwnerStats | undefined }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<section aria-label={t("owner.health")} className={cn(TILE_ROW, "lg:grid-cols-3")}>
			{stats === undefined ? (
				[0, 1, 2, 3, 4, 5].map((index) => <Skeleton key={index} className={TILE_SKELETON} />)
			) : (
				<>
					<StatTile label={t("owner.servers")} value={stats.guilds} icon={Server} tint="text-hue-blue" />
					<StatTile
						label={t("owner.members")}
						value={stats.users}
						icon={Users}
						tint="text-hue-green"
						hint={t("owner.membersHint")}
					/>
					<StatTile label={t("owner.commands")} value={stats.commands} icon={Terminal} tint="text-hue-violet" />
					<StatTile
						label={t("owner.uptime")}
						value={formatUptime(stats.uptimeMs)}
						icon={Clock}
						tint="text-hue-amber"
						hint={t("owner.uptimeHint")}
					/>
					<StatTile
						label={t("owner.memory")}
						value={formatUnit(stats.memoryMb, "megabyte")}
						icon={Cpu}
						tint="text-hue-amber"
					/>
					<StatTile
						label={t("owner.database")}
						value={t(stats.database === "connected" ? "owner.databaseConnected" : "owner.databaseDisconnected")}
						icon={Database}
						tint={stats.database === "connected" ? "text-success" : "text-destructive-text"}
					/>
				</>
			)}
		</section>
	);
}
