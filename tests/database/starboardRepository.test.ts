import { purgeGuild } from "@database/repositories/guildRepository";
import {
	claimStarPost,
	countStarPosts,
	deleteStarPost,
	findStarPost,
	findStarPostByBoardMessage,
	getStarboardSettings,
	markStarPostRemoved,
	recordStars,
	releaseStaleClaim,
	saveStarboardSettings,
	setBoardMessage,
	starPostsOf,
} from "@database/repositories/starboardRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const MESSAGE = "500000000000000001";
const BOARD = "400000000000000009";

const fields = (guildId = GUILD, stars = 3) => ({
	guildId,
	messageId: MESSAGE,
	channelId: "400000000000000001",
	authorId: "100000000000000001",
	stars,
});

describeWithMongo("starboardRepository", () => {
	it("starts a server's settings at the defaults and keeps what is changed", async () => {
		expect(await getStarboardSettings(GUILD)).toBeNull();

		await saveStarboardSettings(GUILD, { channelId: BOARD }, null);
		expect(await getStarboardSettings(GUILD)).toMatchObject({
			enabled: false,
			channelId: BOARD,
			threshold: 3,
			selfStar: false,
		});
	});

	/** Two ⭐ landing together must not both repost the message. */
	it("lets exactly one of several racing claims post", async () => {
		const results = await Promise.all(Array.from({ length: 5 }, () => claimStarPost(fields())));

		expect(results.filter((result) => result.created)).toHaveLength(1);
		expect(new Set(results.map((result) => result.post.messageId))).toEqual(new Set([MESSAGE]));
	});

	/** Issue #143: a claim that never posted kept its message off the board for good. */
	it("lets go of a claim only once it is stale and only if it never posted", async () => {
		await claimStarPost(fields());
		const past = new Date(Date.now() - 60_000);
		const future = new Date(Date.now() + 60_000);

		expect(await releaseStaleClaim(GUILD, MESSAGE, past)).toBe(false);
		await setBoardMessage(GUILD, MESSAGE, { channelId: BOARD, messageId: "600000000000000001" });
		expect(await releaseStaleClaim(GUILD, MESSAGE, future)).toBe(false);

		await deleteStarPost(GUILD, MESSAGE);
		await claimStarPost(fields());
		expect(await releaseStaleClaim(GUILD, MESSAGE, future)).toBe(true);
		expect(await findStarPost(GUILD, MESSAGE)).toBeNull();
	});

	it("keeps one server's posts apart from another's", async () => {
		await claimStarPost(fields(GUILD));
		const elsewhere = await claimStarPost(fields(OTHER));

		expect(elsewhere.created).toBe(true);
		expect(await findStarPost(OTHER, MESSAGE)).not.toBeNull();
	});

	it("finds a post by its repost, and counts only those on the board", async () => {
		await claimStarPost(fields());
		expect(await countStarPosts(GUILD)).toBe(0);

		await setBoardMessage(GUILD, MESSAGE, { channelId: BOARD, messageId: "600000000000000001" });
		await recordStars(GUILD, MESSAGE, 7);

		expect(await findStarPostByBoardMessage(GUILD, "600000000000000001")).toMatchObject({
			messageId: MESSAGE,
			boardChannelId: BOARD,
			stars: 7,
		});
		expect(await countStarPosts(GUILD)).toBe(1);

		await claimStarPost({ ...fields(), messageId: "500000000000000009" });
		const deleted = ["600000000000000001", "500000000000000009", "500000000000000008"];
		expect((await starPostsOf(GUILD, deleted)).map((post) => post.messageId).sort()).toEqual(
			[MESSAGE, "500000000000000009"].sort(),
		);
		expect(await starPostsOf(OTHER, deleted)).toEqual([]);
	});

	/** A repost a moderator deleted must stay off the board, so the record outlives the repost. */
	it("remembers a repost that was taken down", async () => {
		await claimStarPost(fields());
		await setBoardMessage(GUILD, MESSAGE, { channelId: BOARD, messageId: "600000000000000001" });
		await markStarPostRemoved(GUILD, MESSAGE);

		expect(await findStarPost(GUILD, MESSAGE)).toMatchObject({
			removed: true,
			boardChannelId: null,
			boardMessageId: null,
		});
		expect(await countStarPosts(GUILD)).toBe(0);
	});

	it("deletes a post, and everything when the bot leaves", async () => {
		await claimStarPost(fields());
		expect(await deleteStarPost(GUILD, MESSAGE)).toMatchObject({ messageId: MESSAGE });
		expect(await findStarPost(GUILD, MESSAGE)).toBeNull();

		await claimStarPost(fields());
		await saveStarboardSettings(GUILD, { enabled: true }, null);
		await purgeGuild(GUILD);
		expect(await findStarPost(GUILD, MESSAGE)).toBeNull();
		expect(await getStarboardSettings(GUILD)).toBeNull();
	});
});
