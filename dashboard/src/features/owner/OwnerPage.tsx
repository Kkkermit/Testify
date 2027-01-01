import { type AnalyticsWindow, type ReportedLogLevel } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { PageHeader, TabBar, TabContent } from "@/components/primitives";
import { CommandsPage } from "@/features/commands/CommandsPage";
import { runFrom } from "@/features/owner/logs.utils";
import { OWNER_TABS, ownerTabFrom } from "@/features/owner/owner.types";
import { levelFrom, searchWith, windowFrom } from "@/features/owner/owner.utils";
import { AuditTab } from "@/features/owner/tabs/AuditTab";
import { BlacklistTab } from "@/features/owner/tabs/BlacklistTab";
import { ControlTab } from "@/features/owner/tabs/ControlTab";
import { LogsTab } from "@/features/owner/tabs/LogsTab";
import { NotificationsTab } from "@/features/owner/tabs/NotificationsTab";
import { OverviewTab } from "@/features/owner/tabs/OverviewTab";
import { RunnerTab } from "@/features/owner/tabs/RunnerTab";
import { RuntimeTab } from "@/features/owner/tabs/RuntimeTab";
import { UsageTab } from "@/features/owner/tabs/UsageTab";
import { usePageTitle } from "@/hooks/usePageTitle";

export function OwnerPage(): React.JSX.Element {
	const { t } = useTranslation();
	usePageTitle(t("owner.title"));
	const [params, setParams] = useSearchParams();
	const tab = ownerTabFrom(params.get("tab"));

	/** `replace` is for a value that changes as it is typed, where a history entry per keystroke makes Back useless. */
	function put(key: string, value: string | null, replace = false): void {
		setParams(searchWith(params, { [key]: value }), { replace });
	}

	return (
		<>
			<PageHeader title={t("owner.title")} subtitle={t("owner.subtitle")} />

			<TabBar
				label={t("owner.title")}
				tabs={OWNER_TABS}
				active={tab}
				onSelect={(next) => {
					// `q` is the search on both the Logs and the Commands tab, and one is no search of the other.
					setParams(searchWith(params, { tab: next, q: null }));
				}}
			/>

			<TabContent label={t("owner.title")} active={tab}>
				{tab === "overview" && <OverviewTab />}
				{tab === "usage" && (
					<UsageTab
						days={windowFrom(params.get("days"))}
						onWindow={(days: AnalyticsWindow) => {
							put("days", String(days));
						}}
					/>
				)}
				{tab === "logs" && (
					<LogsTab
						run={runFrom(params.get("run"))}
						level={levelFrom(params.get("level"))}
						search={params.get("q") ?? ""}
						grouped={params.get("lines") !== "all"}
						paused={params.get("paused") === "1"}
						onRun={(next) => {
							put("run", next);
						}}
						onLevel={(level: ReportedLogLevel) => {
							put("level", level);
						}}
						onSearch={(next) => {
							put("q", next, true);
						}}
						onGrouped={(next) => {
							put("lines", next ? null : "all");
						}}
						onPause={(next) => {
							put("paused", next ? "1" : "0");
						}}
					/>
				)}
				{tab === "commands" && <CommandsPage scope="global" />}
				{tab === "audit" && <AuditTab />}
				{tab === "run" && <RunnerTab />}
				{tab === "blacklist" && <BlacklistTab />}
				{tab === "notifications" && <NotificationsTab />}
				{tab === "runtime" && <RuntimeTab />}
				{tab === "control" && <ControlTab />}
			</TabContent>
		</>
	);
}
