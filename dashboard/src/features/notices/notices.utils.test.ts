import { type FeedNotice } from "@testify/shared";
import { acknowledgedIn } from "@/features/notices/notices.utils";
import { musicNotice } from "@/test/fixtures/bot";

const OLDER: FeedNotice = { ...musicNotice, id: "b".repeat(24), title: "Casino maintenance" };

describe("acknowledgedIn", () => {
	it("gives only the one pressed, and counts the reader once", () => {
		const feed = { notices: [musicNotice, OLDER, { ...OLDER, id: "c".repeat(24), acknowledged: true }], unread: 1 };

		expect(
			acknowledgedIn(feed, musicNotice.id).notices.map((notice) => [notice.ackCount, notice.acknowledged]),
		).toEqual([
			[4, true],
			[3, false],
			[3, true],
		]);
		expect(acknowledgedIn(feed, "c".repeat(24))).toEqual(feed);
		expect(acknowledgedIn(feed, musicNotice.id).unread).toBe(1);
	});
});
