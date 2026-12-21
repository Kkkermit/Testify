import { Giveaway as LiveGiveaway, type GiveawayData } from "discord-giveaways";
import { type TestifyClient } from "@core/client";
import { logRing } from "@core/logRing";
import { type ActivityRecord } from "@database/models/activityLog.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import { forgetInLogs } from "@database/repositories/logRepository";
import { eraseAccount } from "@lib/account/accountActions.util";
import { activityRecorder } from "@lib/bot/activityLog.util";
import { giveaways } from "@lib/giveaways/giveaways.util";
import { activity } from "@lib/info/activity.util";

// The real manager reads every giveaway from the database as it is made; this one starts empty and reads nothing.
jest.mock("discord-giveaways", () => {
	const actual = jest.requireActual<object>("discord-giveaways");
	class GiveawaysManager {
		giveaways: unknown[] = [];
		constructor(readonly client: unknown) {}
	}
	return { ...actual, GiveawaysManager };
});

jest.mock("@database/repositories/accountRepository", () => ({
	eraseUserData: jest.fn(() =>
		Promise.resolve([
			{ channelId: "400000000000000001", messageId: "500000000000000001" },
			{ channelId: "400000000000000002", messageId: "500000000000000002" },
		]),
	),
}));

jest.mock("@database/repositories/logRepository", () => ({ forgetInLogs: jest.fn(() => Promise.resolve()) }));

const PERSON = "100000000000000001";

function doneBy(actorId: string): ActivityRecord {
	return {
		at: new Date(),
		kind: "command",
		developer: false,
		outcome: "ok",
		reason: null,
		actorId,
		actorTag: "someone",
		guildId: null,
		channelId: null,
		surface: "slash",
		name: "ping",
		options: [],
		summary: null,
		durationMs: 1,
	};
}

function clientWith(fetchChannel: (id: string) => Promise<unknown>, env: object = {}): TestifyClient {
	return {
		env,
		shardlens: null,
		channels: { fetch: jest.fn(fetchChannel) },
		logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn() },
	} as unknown as TestifyClient;
}

describe("eraseAccount", () => {
	/** An idea's post quotes somebody's words, so it goes with the record that held them. */
	it("takes down the idea posts, and one Discord refuses does not stop the rest", async () => {
		const deleted: string[] = [];
		const client = clientWith((id) =>
			id === "400000000000000001"
				? Promise.reject(new Error("Missing Access"))
				: Promise.resolve({
						isTextBased: () => true,
						messages: { delete: (messageId: string) => Promise.resolve(void deleted.push(messageId)) },
					}),
		);

		await eraseAccount(client, PERSON);

		expect(jest.mocked(eraseUserData)).toHaveBeenCalledWith(PERSON);
		expect(deleted).toEqual(["500000000000000002"]);
	});

	/** The collector holds their interactions under hashes of their id, which only the bot can work out. */
	it("asks the Shardlens collector to forget them too, when there is one", async () => {
		const forgetUser = jest.fn(() => Promise.resolve({ erased: 3 }));
		const client = {
			...clientWith(() => Promise.resolve(null)),
			shardlens: { forgetUser },
		} as unknown as TestifyClient;

		expect(await eraseAccount(client, PERSON)).toBe("erased");
		expect(forgetUser).toHaveBeenCalledWith(PERSON);
	});

	/**
	 * `forgetUser` never throws, and a collector set up but not started this run still holds them, yet both were told
	 * everything was gone.
	 */
	it("says the analytics were not reached when the erase fails or Shardlens did not start, and never names them", async () => {
		const failing = {
			...clientWith(() => Promise.resolve(null)),
			shardlens: { forgetUser: jest.fn(() => Promise.resolve(undefined)) },
		} as unknown as TestifyClient;
		const notStarted = clientWith(() => Promise.resolve(null), { SHARDLENS_MONGODB: "true" });
		const neverSetUp = clientWith(() => Promise.resolve(null));

		expect(await eraseAccount(failing, PERSON)).toBe("failed");
		expect(await eraseAccount(notStarted, PERSON)).toBe("failed");
		expect(await eraseAccount(neverSetUp, PERSON)).toBe("off");

		for (const client of [failing, notStarted]) {
			expect(jest.mocked(client.logger.warn).mock.calls.map(([message]) => String(message))).toEqual([
				expect.stringMatching(/^\[SHARDLENS\] .*\/privacy erase/),
			]);
			expect(JSON.stringify(jest.mocked(client.logger.warn).mock.calls)).not.toContain(PERSON);
		}
		expect(neverSetUp.logger.warn).not.toHaveBeenCalled();
	});

	/** Counts held in memory would write a fresh row about them on the next flush. */
	it("forgets the messages counted for them but not yet written", async () => {
		const client = clientWith(() => Promise.resolve(null));
		activity.count({ guildId: "900000000000000001", channelId: "400000000000000001", userId: PERSON });
		activity.count({ guildId: "900000000000000001", channelId: "400000000000000001", userId: "100000000000000002" });

		await eraseAccount(client, PERSON);

		expect(activity.drain().members.map((member) => member.userId)).toEqual(["100000000000000002"]);
	});

	/** The audit trail writes what it has queued every few seconds, which would store them again after the erasure. */
	it("forgets what they did that the audit trail has not written yet", async () => {
		activityRecorder.record(doneBy(PERSON), "commands");
		activityRecorder.record(doneBy("100000000000000002"), "commands");

		await eraseAccount(
			clientWith(() => Promise.resolve(null)),
			PERSON,
		);

		expect(activityRecorder.pending().map((entry) => entry.actorId)).toEqual(["100000000000000002"]);
	});

	/** A batch already on its way would otherwise land after the erasure had looked, and keep them for 30 days. */
	it("erases only once the audit trail's batch on its way has landed", async () => {
		let land: () => void = () => undefined;
		const settled = jest
			.spyOn(activityRecorder, "settled")
			.mockReturnValueOnce(new Promise<void>((resolve) => (land = resolve)));
		jest.mocked(eraseUserData).mockClear();

		const erasing = eraseAccount(
			clientWith(() => Promise.resolve(null)),
			PERSON,
		);
		await Promise.resolve();
		expect(jest.mocked(eraseUserData)).not.toHaveBeenCalled();

		land();
		await erasing;
		expect(jest.mocked(eraseUserData)).toHaveBeenCalledWith(PERSON);
		settled.mockRestore();
	});

	/** The owner console keeps six runs of logs, and a line naming them is about them like any other record. */
	it("forgets the log lines that mention them, in memory and in every stored run", async () => {
		logRing.clear();
		logRing.push({ at: 0, level: "error", message: "[COMMAND_ERROR] A command failed.", context: { user: PERSON } });
		logRing.push({ at: 1, level: "info", message: "[READY] Online", context: {} });

		await eraseAccount(
			clientWith(() => Promise.resolve(null)),
			PERSON,
		);

		expect(jest.mocked(forgetInLogs)).toHaveBeenCalledWith(PERSON);
		expect(logRing.recent().lines.map((line) => line.message)).toEqual(["[READY] Online"]);
	});

	/** The giveaways manager writes each giveaway back whole from memory, which put an erased host and winner back. */
	it("takes them out of the giveaways held in memory, so the next write cannot bring them back", async () => {
		const client = clientWith(() => Promise.resolve(null));
		const manager = giveaways(client);
		const stored: GiveawayData = {
			messageId: "500000000000000009",
			channelId: "400000000000000009",
			guildId: "900000000000000001",
			startAt: 0,
			endAt: 1,
			ended: true,
			winnerCount: 2,
			prize: "Nitro",
			messages: {} as GiveawayData["messages"],
			hostedBy: `<@${PERSON}>`,
			winnerIds: [PERSON, "100000000000000002"],
		};
		const live = new LiveGiveaway(manager, stored);
		manager.giveaways.push(live);

		await eraseAccount(client, PERSON);

		expect(JSON.stringify(live.data)).not.toContain(PERSON);
		expect(live.data.winnerIds).toEqual(["0", "100000000000000002"]);
	});
});
