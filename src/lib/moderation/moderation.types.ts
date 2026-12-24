import { type BypassPermission } from "@testify/shared";

export interface AntiLinkPanelState {
	enabled: boolean;
	bypass: BypassPermission;
	note?: string;
}
