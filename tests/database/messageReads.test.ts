import { Counting } from "@database/models/counting.schema";
import { LevelConfig, UserLevel } from "@database/models/levelling.schema";
import { StarboardSettingsConfig } from "@database/models/starboard.schema";
import { Sticky } from "@database/models/sticky.schema";
import { TempVoiceSettingsConfig } from "@database/models/tempVoice.schema";
import { TreasureConfig } from "@database/models/treasure.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import { disableCounting, getCounting, setCounting } from "@database/repositories/countingRepository";
import {
	awardXp,
	deleteLevelSettings,
	getLevelSettings,
	saveLevelSettings,
} from "@database/repositories/levelRepository";
import {
	getStarboardSettings,
	purgeStarboard,
	saveStarboardSettings,
} from "@database/repositories/starboardRepository";
import { bumpSticky, removeSticky, setSticky } from "@database/repositories/stickyRepository";
import {
	getTempVoiceSettings,
	purgeTempVoice,
	saveTempVoiceSettings,
} from "@database/repositories/tempVoiceRepository";
import { getTreasureConfig, purgeTreasure, saveTreasureConfig } from "@database/repositories/treasureRepository";
import { DELETED_USER_ID } from "@testify/shared";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const CHANNEL = "400000000000000001";
const MEMBER = "100000000000000001";
const LEVELS = { isDisabled: true };
const TREASURE = { isEnabled: true, lastModifiedBy: MEMBER };

/** Every message, deletion or voice move in every server reaches these, so one that uses none must not cost a query each. */
describeWithMongo("what ordinary activity asks of the database", () => {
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
		{
			name: "the starboard",
			asks: () => jest.spyOn(StarboardSettingsConfig.collection, "findOne"),
			read: () => getStarboardSettings(GUILD),
			save: () => saveStarboardSettings(GUILD, { enabled: true }, MEMBER),
			remove: () => purgeStarboard(GUILD),
			found: expect.objectContaining({ enabled: true }) as unknown,
		},
		{
			name: "voice channels on demand",
			asks: () => jest.spyOn(TempVoiceSettingsConfig.collection, "findOne"),
			read: () => getTempVoiceSettings(GUILD),
			save: () => saveTempVoiceSettings(GUILD, { enabled: true }, MEMBER),
			remove: () => purgeTempVoice(GUILD),
			found: expect.objectContaining({ enabled: true }) as unknown,
		},
	];

	beforeEach(async () => {
		for (const { remove } of features) await remove();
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

	/** MongoDB logs a warning for every upsert a unique index refuses, and most messages arrive during a cooldown. */
	it("is one write for a member's experience, and no upsert while they are cooling down", async () => {
		await awardXp(GUILD, MEMBER, 10);
		const writes = jest.spyOn(UserLevel.collection, "findOneAndUpdate");
		try {
			expect(await awardXp(GUILD, MEMBER, 10, 0)).toMatchObject({ record: { xp: 20 } });
			expect(writes).toHaveBeenCalledTimes(1);

			expect(await awardXp(GUILD, MEMBER, 10)).toBeNull();
			const upsert: unknown = expect.objectContaining({ upsert: true });
			expect(writes).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), upsert);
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
