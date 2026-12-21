import { type NoticeFeed, type NoticeTone } from "@testify/shared";
import { type BadgeTone } from "@/components/primitives/Badge";
import { type TranslationKey } from "@/i18n";

export const NOTICE_TONE_LABELS: Record<NoticeTone, TranslationKey> = {
	info: "notices.toneInfo",
	problem: "notices.toneProblem",
	fixed: "notices.toneFixed",
};

export const NOTICE_TONE_BADGES: Record<NoticeTone, BadgeTone> = {
	info: "muted",
	problem: "warning",
	fixed: "success",
};

export function newNoticeIds(notices: readonly { id: string }[], unread: number): Set<string> {
	return new Set(notices.slice(0, unread).map((notice) => notice.id));
}

/** An edit within this long of posting is the same moment, not an edit worth mentioning. */
const EDIT_GRACE_MS = 60_000;

export function wasEdited(notice: { publishedAt: string; updatedAt: string }): boolean {
	return Date.parse(notice.updatedAt) - Date.parse(notice.publishedAt) > EDIT_GRACE_MS;
}

/** The feed as it will be once the reader's thumbs up lands: theirs, and counted once. */
export function acknowledgedIn(feed: NoticeFeed, noticeId: string): NoticeFeed {
	return {
		...feed,
		notices: feed.notices.map((notice) =>
			notice.id !== noticeId || notice.acknowledged
				? notice
				: { ...notice, acknowledged: true, ackCount: notice.ackCount + 1 },
		),
	};
}
