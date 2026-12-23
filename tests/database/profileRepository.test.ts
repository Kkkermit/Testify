import { Types } from "mongoose";
import { Profile } from "@database/models/profile.schema";
import { getProfile, saveProfile, shownDirectMessage } from "@database/repositories/profileRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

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

describeWithMongo("a profile", () => {
	it("is read as the JavaScript bot saved it, until its owner saves it again", async () => {
		const createdAt = new Date("2025-06-01T12:00:00.000Z");
		await Profile.collection.insertOne({
			userId: "1",
			about: "me",
			favoriteSong: "a song",
			favoriteGame: "chess",
			createdAt,
		});

		expect(await getProfile("1")).toEqual({
			userId: "1",
			about: "me",
			favouriteSong: "a song",
			favouriteGame: "chess",
			hobbies: null,
			birthday: null,
			createdAt,
			updatedAt: createdAt,
		});

		await saveProfile("1", { about: "me", favouriteSong: "another", favouriteGame: null });
		expect(await getProfile("1")).toMatchObject({ favouriteSong: "another", favouriteGame: null });
	});
});
