import { tidyNoticeAcks } from "@database/repositories/noticeRepository";

/** A backstop for the thumbs up a failed cleanup or two crossing edits left out of step with their notification. */
export async function sweepNoticeAcks(): Promise<void> {
	await tidyNoticeAcks();
}
