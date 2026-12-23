import { Blacklist } from "@database/models/moderation.schema";
import { clearBlacklistCache, findBlacklistEntry, listBlacklist } from "@database/repositories/blacklistRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

describeWithMongo("blacklistRepository", () => {
	beforeEach(() => clearBlacklistCache());

	it("dates a block the JavaScript bot saved, which has no date and may have no reason", async () => {
		const { insertedId } = await Blacklist.collection.insertOne({ userId: "1" });
		const added = insertedId.getTimestamp();
		const entry = { userId: "1", reason: "No reason provided", createdAt: added, updatedAt: added };

		expect(await findBlacklistEntry("1")).toEqual(entry);
		expect(await listBlacklist()).toEqual([entry]);
	});
});
