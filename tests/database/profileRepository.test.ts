import { Types } from "mongoose";
import { shownDirectMessage } from "@database/repositories/profileRepository";

const AUTHOR = "100000000000000003";

describe("a stored direct message, as every reader sees it", () => {
	const _id = new Types.ObjectId();

	it("keeps a message the bot records now as it is", () => {
		const createdAt = new Date("2026-12-01T09:00:00.000Z");
		const record = { _id, authorId: AUTHOR, authorTag: "sam", content: "hi", attachmentUrls: ["https://a"], createdAt };

		expect(shownDirectMessage(record)).toEqual(record);
	});

	/** The JavaScript bot wrote `timestamp` and nothing of the tag or the attachment list, and the console threw on it. */
	it("reads the JavaScript bot's timestamp as when it was sent, and fills in what it never wrote", () => {
		const timestamp = new Date("2025-06-01T12:00:00.000Z");

		expect(shownDirectMessage({ _id, authorId: AUTHOR, timestamp })).toEqual({
			_id,
			authorId: AUTHOR,
			authorTag: null,
			content: "",
			attachmentUrls: [],
			createdAt: timestamp,
		});
	});

	it("takes the time from the id when a record has no date it can use", () => {
		expect(shownDirectMessage({ _id, authorId: AUTHOR, timestamp: "yesterday" }).createdAt).toEqual(_id.getTimestamp());
	});
});
