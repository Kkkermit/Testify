import { Counting } from "@database/models/counting.schema";
import { LevelConfig, UserLevel } from "@database/models/levelling.schema";
import { Sticky } from "@database/models/sticky.schema";
import { TreasureConfig } from "@database/models/treasure.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import { disableCounting, getCounting, purgeCounting, setCounting } from "@database/repositories/countingRepository";
import {
	awardXp,
	deleteLevelSettings,
	getLevelSettings,
	saveLevelSettings,
} from "@database/repositories/levelRepository";
import { bumpSticky, purgeSticky, removeSticky, setSticky } from "@database/repositories/stickyRepository";
import { getTreasureConfig, purgeTreasure, saveTreasureConfig } from "@database/repositories/treasureRepository";
import { DELETED_USER_ID } from "@testify/shared";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const CHANNEL = "400000000000000001";
const MEMBER = "100000000000000001";
const LEVELS = { isDisabled: true };
const TREASURE = { isEnabled: true, lastModifiedBy: MEMBER };

/** Every message in every server reaches these, so a server that uses none of them must not cost a query for each. */
describeWithMongo("what each message asks of the database", () => {
	const features = [
		{
			name: "levelling",
			asks: () => jest.spyOn(LevelConfig.collection, "findOne"),
			read: () => getLevelSettings(GUILD),
			save: () => saveLevelSettings(GUILD, LEVELS),
			remove: () => deleteLevelSettings(GUILD),
			found: expect.objectContaining(LEVELS) as unknown,
		},
		{
			name: "counting",
			asks: () => jest.spyOn(Counting.collection, "findOne"),
			read: () => getCounting(GUILD),
			save: () => setCounting(GUILD, CHANNEL, 100),
			remove: () => disableCounting(GUILD),
			found: expect.objectContaining({ channelId: CHANNEL }) as unknown,
		},
		{
			name: "sticky messages",
			asks: () => jest.spyOn(Sticky.collection, "findOneAndUpdate"),
			read: () => bumpSticky(GUILD, CHANNEL),
			save: () => setSticky(GUILD, CHANNEL, "Read the rules", 1),
			remove: () => removeSticky(GUILD, CHANNEL),
			found: expect.objectContaining({ message: "Read the rules" }) as unknown,
		},
		{
			name: "treasure drops",
			asks: () => jest.spyOn(TreasureConfig.collection, "findOne"),
			read: () => getTreasureConfig(GUILD),
			save: () => saveTreasureConfig(GUILD, TREASURE),
			remove: () => purgeTreasure(GUILD),
			found: expect.objectContaining({ isEnabled: true }) as unknown,
		},
	];

	beforeEach(async () => {
		await Promise.all([deleteLevelSettings(GUILD), purgeCounting(GUILD), purgeSticky(GUILD), purgeTreasure(GUILD)]);
	});

	it.each(features)("is nothing more for $name once a server is known not to use it", async ({ asks, read }) => {
		await read();
		const asked = asks();
		try {
			expect(await read()).toBeNull();
			expect(asked).not.toHaveBeenCalled();
		} finally {
			asked.mockRestore();
		}
	});

	it.each(features)("follows $name being turned on and off at once", async ({ read, save, remove, found }) => {
		expect(await read()).toBeNull();
		await save();
		expect(await read()).toEqual(found);
		await remove();
		expect(await read()).toBeNull();
	});

	it("forgets who set treasure drops up with the rest of their data", async () => {
		await saveTreasureConfig(GUILD, TREASURE);
		expect(await getTreasureConfig(GUILD)).toMatchObject({ createdBy: MEMBER });
		await eraseUserData(MEMBER);
		expect(await getTreasureConfig(GUILD)).toMatchObject({ createdBy: DELETED_USER_ID });
	});

	it("is one write for a member's experience, and none that lands while they are cooling down", async () => {
		const writes = jest.spyOn(UserLevel.collection, "findOneAndUpdate");
		try {
			expect(await awardXp(GUILD, MEMBER, 10)).toMatchObject({ record: { xp: 10, level: 0 }, previousLevel: 0 });
			expect(writes).toHaveBeenCalledTimes(1);

			const after = await UserLevel.collection.findOne({ guildId: GUILD, userId: MEMBER });
			expect(await awardXp(GUILD, MEMBER, 10)).toBeNull();
			expect(writes).toHaveBeenCalledTimes(2);
			expect(await UserLevel.collection.findOne({ guildId: GUILD, userId: MEMBER })).toEqual(after);
		} finally {
			writes.mockRestore();
		}
	});

	it("gives two first messages at once one record and one award", async () => {
		const awards = await Promise.all([awardXp(GUILD, MEMBER, 10), awardXp(GUILD, MEMBER, 10)]);

		expect(awards.filter((award) => award !== null)).toHaveLength(1);
		expect(await UserLevel.collection.countDocuments({ guildId: GUILD, userId: MEMBER })).toBe(1);
	});
});
