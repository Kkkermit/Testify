import mongoose from "mongoose";
import { createLogger } from "@core/logger";
import { buildIndexes } from "@database/indexes.util";
import { Economy } from "@database/models/economy.schema";
import { TreasureConfig } from "@database/models/treasure.schema";
import { adjustWallet } from "@database/repositories/economyRepository";
import { saveTreasureConfig } from "@database/repositories/treasureRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const OLD_RECORDS = [
	{ Guild: "a", User: "1" },
	{ Guild: "b", User: "2" },
];

const logger = createLogger("fatal", false);

async function firstStartOn(records: Record<string, unknown>[]): Promise<void> {
	await Economy.collection.dropIndexes();
	await Economy.collection.insertMany(records);
	Object.assign(Economy, { $init: undefined });
	await buildIndexes(logger);
}

describeWithMongo("buildIndexes", () => {
	let warn: jest.SpyInstance;
	beforeEach(() => {
		warn = jest.spyOn(logger, "warn");
	});

	afterEach(async () => {
		await Economy.collection.drop();
		await Economy.syncIndexes();
	});

	it("keeps one account each beside the records the JavaScript bot left", async () => {
		await firstStartOn(OLD_RECORDS);
		await Promise.all(Array.from({ length: 20 }, () => adjustWallet("111", "222", 5)));

		expect(await Economy.countDocuments({ guildId: "111", userId: "222" })).toBe(1);
		expect(warn).not.toHaveBeenCalled();
	});

	it("says which records are already kept twice", async () => {
		await firstStartOn([
			{ guildId: "111", userId: "222" },
			{ guildId: "111", userId: "222" },
		]);

		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({ collection: "economies" }),
			expect.stringContaining("economies"),
		);
	});

	it("lets the bot log in when the database cannot finish an index", async () => {
		Object.assign(Economy, { $init: new Promise(() => undefined) });
		await buildIndexes(logger, 10);
		Object.assign(Economy, { $init: undefined });

		expect(warn).toHaveBeenCalledWith(expect.stringContaining("still building"));
	});

	it("drops the old index that let only one server save treasure settings", async () => {
		await mongoose.connection.collection(TreasureConfig.collection.name).createIndex({ Guild: 1 }, { unique: true });
		await buildIndexes(logger);

		await saveTreasureConfig("111", { lastModifiedBy: "222" });
		await saveTreasureConfig("333", { lastModifiedBy: "222" });
		expect(await TreasureConfig.countDocuments()).toBe(2);
	});

	it("drops the indexes no read used, and keeps the one that holds an account to one record", async () => {
		await Economy.collection.createIndex({ guildId: 1, wallet: -1 });
		await Economy.collection.createIndex({ guildId: 1, bank: -1 });
		await buildIndexes(logger);

		expect(Object.keys(await Economy.collection.indexInformation())).toEqual(["_id_", "guildId_1_userId_1"]);
		expect(warn).not.toHaveBeenCalled();
	});
});
