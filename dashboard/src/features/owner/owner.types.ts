import { Activity, Ban, Bell, FileSearch, Play, Power, ScrollText, Server, Terminal, Wrench } from "lucide-react";
import { type TabDefinition } from "@/components/primitives";

export const OWNER_TABS = [
	{ key: "overview", label: "owner.tabOverview", icon: Activity },
	{ key: "usage", label: "owner.tabUsage", icon: Server },
	{ key: "commands", label: "owner.tabCommands", icon: Terminal },
	{ key: "audit", label: "owner.tabAudit", icon: FileSearch },
	{ key: "logs", label: "owner.tabLogs", icon: ScrollText },
	{ key: "run", label: "owner.tabRun", icon: Play },
	{ key: "blacklist", label: "owner.tabBlacklist", icon: Ban },
	{ key: "notifications", label: "owner.tabNotifications", icon: Bell },
	{ key: "runtime", label: "owner.tabRuntime", icon: Wrench },
	{ key: "control", label: "owner.tabControl", icon: Power },
] as const satisfies readonly TabDefinition[];

type OwnerTab = (typeof OWNER_TABS)[number]["key"];

export function ownerTabFrom(raw: string | null): OwnerTab {
	const found = OWNER_TABS.find((tab) => tab.key === raw);
	return found?.key ?? "overview";
}
