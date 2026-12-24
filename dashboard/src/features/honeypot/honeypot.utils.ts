import {
	DEFAULT_HONEYPOT_MESSAGE,
	type HoneypotOverview,
	type HoneypotPatch,
	honeypotState,
	type HoneypotState,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { featureLabel } from "@/features/guild-overview/featureStatus.labels";
import { type TranslationKey } from "@/i18n";

const SUMMARIES: Record<HoneypotState, TranslationKey> = {
	none: "honeypot.summaryNone",
	gone: "honeypot.summaryGone",
	off: "honeypot.summaryOff",
	used: "honeypot.summaryUsed",
	stuck: "honeypot.summaryStuck",
	oneWay: "honeypot.summaryOneWay",
	set: "honeypot.summarySet",
};

export function honeypotSummary(
	settings: HoneypotOverview,
	channel: string,
	channelGone: boolean,
	t: TFunction,
): string {
	const { usedBy } = settings;
	const feature = usedBy === null ? "" : featureLabel(usedBy.key, usedBy.label, t);
	return t(SUMMARIES[honeypotState(settings, channelGone)], { channel, feature });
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
		Object.assign(next, { canPost: true, isOpen: true, warningPosted: true, usedBy: null });
		if (patch.channelId === null) next.enabled = false;
	}
	return next;
}
