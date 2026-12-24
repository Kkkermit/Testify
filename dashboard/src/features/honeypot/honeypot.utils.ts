import { DEFAULT_HONEYPOT_MESSAGE, type HoneypotOverview, type HoneypotPatch } from "@testify/shared";
import { type TFunction } from "i18next";
import { type TranslationKey } from "@/i18n";

/** The heading `honeypotWarning` puts above whatever was written, in English as the bot's own words are. */
export const WARNING_HEADING = "## 🚫 Do not post in this channel";

type TrapState = "none" | "gone" | "off" | "stuck" | "oneWay" | "set";

const SUMMARIES: Record<TrapState, TranslationKey> = {
	none: "honeypot.summaryNone",
	gone: "honeypot.summaryGone",
	off: "honeypot.summaryOff",
	stuck: "honeypot.summaryStuck",
	oneWay: "honeypot.summaryOneWay",
	set: "honeypot.summarySet",
};

type Judged = Pick<HoneypotOverview, "enabled" | "channelId" | "canBan" | "canInvite" | "isOpen">;

function trapState(settings: Judged, channelGone: boolean): TrapState {
	if (settings.channelId === null) return "none";
	if (channelGone) return "gone";
	if (!settings.enabled) return "off";
	if (!settings.canBan || !settings.isOpen) return "stuck";
	return settings.canInvite ? "set" : "oneWay";
}

export function honeypotSummary(settings: Judged, channel: string, channelGone: boolean, t: TFunction): string {
	return t(SUMMARIES[trapState(settings, channelGone)], { channel });
}

/** The page as the change should leave it; nothing is known to be wrong with a new channel until the server answers. */
export function withPatch(current: HoneypotOverview, patch: HoneypotPatch): HoneypotOverview {
	const next = { ...current };
	for (const [key, value] of Object.entries(patch)) {
		if (value !== undefined) Object.assign(next, { [key]: value });
	}

	if (patch.message === "") next.message = DEFAULT_HONEYPOT_MESSAGE;
	if (patch.enabled === true) next.warningPosted = true;
	if (patch.channelId !== undefined) {
		Object.assign(next, { canPost: true, isOpen: true, warningPosted: true });
		if (patch.channelId === null) next.enabled = false;
	}
	return next;
}
