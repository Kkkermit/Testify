import { Collection } from "discord.js";
import { type Command } from "@core/command";
import { createLogger } from "@core/logger";
import { because } from "@core/why";
import { type ActivityRecord } from "@database/models/activityLog.schema";
import { appendActivity } from "@database/repositories/activityRepository";
import { getActivitySettings } from "@database/repositories/botSettingsRepository";
import {
	ACTIVITY_RECORDER,
	ActivityRecorder,
	activityRecorder,
	recordCommandActivity,
	recordComponentActivity,
	recordDashboardActivity,
} from "@lib/bot/activityLog.util";
import { ACTIVITY_DEFAULTS, ACTIVITY_LIMITS } from "@testify/shared";
import { CHANNEL_ID, createMockClient, createMockInteraction, createMockUser } from "@tests/helpers/mocks";

jest.mock("@database/repositories/activityRepository", () => ({ appendActivity: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/repositories/botSettingsRepository", () => ({ getActivitySettings: jest.fn() }));

const logger = createLogger("fatal", false);

function entry(actorId = "100000000000000001"): ActivityRecord {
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
		durationMs: 3,
	};
}

const evalLike: Command = {
	name: "eval",
	description: "d",
	category: "owner",
	ownerOnly: true,
	options: [{ name: "code", description: "d", type: "string", required: true }],
	run: () => Promise.resolve(),
};

const askLike: Command = {
	name: "ask",
	description: "d",
	category: "info",
	options: [{ name: "question", description: "d", type: "string", required: true, unlogged: true }],
	run: () => Promise.resolve(),
};

describe("the audit trail's recorder", () => {
	beforeEach(() => {
		jest.mocked(appendActivity).mockReset().mockResolvedValue();
		jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS });
		activityRecorder.forget("100000000000000001");
	});

	/** One write a flush, never one per action, so a busy bot is not a write per click. */
	it("writes what was queued in one batch, and nothing when nothing was", async () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));
		recorder.record(entry(), "commands");
		recorder.record(entry(), "commands");

		await recorder.flush(logger);
		await recorder.flush(logger);

		expect(appendActivity).toHaveBeenCalledTimes(1);
		expect(jest.mocked(appendActivity).mock.calls[0]?.[0]).toHaveLength(2);
	});

	it("keeps a kind its switch has turned off out, and an owner-only command in whatever the switches say", async () => {
		const recorder = new ActivityRecorder(() =>
			Promise.resolve({ commands: false, components: false, dashboard: false, directMessages: false }),
		);

		recorder.record(entry(), "commands");
		recorder.record({ ...entry(), developer: true }, null);
		await recorder.flush(logger);

		expect(appendActivity).toHaveBeenCalledWith([expect.objectContaining({ developer: true })]);
	});

	/** A dashboard save once waited on reading the switches; queueing must not touch the database at all. */
	it("queues without reading the switches, which are read once a flush", async () => {
		const read = jest.fn(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));
		const recorder = new ActivityRecorder(read);

		recorder.record(entry(), "commands");
		recorder.record(entry(), "components");
		expect(read).not.toHaveBeenCalled();

		await recorder.flush(logger);
		expect(read).toHaveBeenCalledTimes(1);
	});

	/** The database being away costs nothing but the wait, up to a bound, so memory cannot grow for ever. */
	it("holds a batch the database refused for the next flush, and drops the oldest past the bound", async () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));
		jest.mocked(appendActivity).mockRejectedValueOnce(new Error("down"));
		recorder.record(entry(), "commands");

		await recorder.flush(logger);
		expect(recorder.pending()).toHaveLength(1);

		for (let index = 0; index < ACTIVITY_RECORDER.maxWaiting + 5; index += 1) {
			recorder.record({ ...entry(), name: String(index) }, "commands");
		}
		expect(recorder.pending()).toHaveLength(ACTIVITY_RECORDER.maxWaiting);
		expect(recorder.pending()[0]?.name).not.toBe("ping");
	});

	/** Anybody can press buttons faster than an owner reads, so the bound must not be a way to bury an attempt at `/eval`. */
	it("drops what a switch governs before an owner-only command when the bound is passed", () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));
		recorder.record({ ...entry(), developer: true, name: "eval" }, null);

		for (let index = 0; index < ACTIVITY_RECORDER.maxWaiting + 5; index += 1) {
			recorder.record({ ...entry(), name: String(index) }, "components");
		}

		expect(recorder.pending()).toHaveLength(ACTIVITY_RECORDER.maxWaiting);
		expect(recorder.pending()[0]).toMatchObject({ name: "eval", developer: true });
	});

	it("still holds to the bound when everything waiting is kept whatever the switches say", () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));

		for (let index = 0; index < ACTIVITY_RECORDER.maxWaiting + 5; index += 1) {
			recorder.record({ ...entry(), developer: true, name: String(index) }, null);
		}

		expect(recorder.pending()).toHaveLength(ACTIVITY_RECORDER.maxWaiting);
		expect(recorder.pending()[0]?.name).toBe("5");
	});

	it("records with the defaults when the switches cannot be read", async () => {
		const recorder = new ActivityRecorder(() => Promise.reject(new Error("no database")));

		recorder.record(entry(), "commands");
		await recorder.flush(logger);

		expect(jest.mocked(appendActivity).mock.calls[0]?.[0]).toHaveLength(1);
	});

	it("forgets what one person did that has not been written yet", () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));
		recorder.record(entry("100000000000000001"), "commands");
		recorder.record(entry("100000000000000002"), "commands");

		recorder.forget("100000000000000001");

		expect(recorder.pending().map((kept) => kept.actorId)).toEqual(["100000000000000002"]);
	});

	/** The form that deletes somebody's data is recorded once its handler returns, which is after the erasure. */
	it("records nothing more of somebody who just deleted their data, the press that deleted it included", async () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));

		recorder.forget("100000000000000001");
		recorder.record({ ...entry("100000000000000001"), kind: "component", name: "deletemydata · erase" }, "components");
		recorder.record(entry("100000000000000002"), "commands");
		await recorder.flush(logger);

		expect(
			jest
				.mocked(appendActivity)
				.mock.calls.flat(2)
				.map((kept) => kept.actorId),
		).toEqual(["100000000000000002"]);
	});

	it("still records an owner-only command tried straight after, which is recorded whatever anything says", async () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));

		recorder.forget("100000000000000001");
		recorder.record({ ...entry("100000000000000001"), developer: true, name: "eval" }, null);
		await recorder.flush(logger);

		expect(appendActivity).toHaveBeenCalledWith([expect.objectContaining({ name: "eval" })]);
	});

	/** A flush had already taken the queue, so an erasure during it found nothing queued and the write stored them. */
	it("leaves somebody out of a write already under way when they ask to be forgotten", async () => {
		let answer: (settings: typeof ACTIVITY_DEFAULTS) => void = () => undefined;
		const recorder = new ActivityRecorder(
			async () =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);
		recorder.record(entry("100000000000000001"), "commands");
		recorder.record(entry("100000000000000002"), "commands");

		const flushing = recorder.flush(logger);
		recorder.forget("100000000000000001");
		answer({ ...ACTIVITY_DEFAULTS });
		await flushing;

		const written = jest.mocked(appendActivity).mock.calls[0]?.[0] ?? [];
		expect(written.map((kept) => kept.actorId)).toEqual(["100000000000000002"]);
	});

	/** A batch on its way when they are forgotten would land after the erasure had looked, or come back with a retry. */
	it("lets the erasure wait for a batch already on its way, and holds nothing of theirs back for a retry", async () => {
		const recorder = new ActivityRecorder(() => Promise.resolve({ ...ACTIVITY_DEFAULTS }));
		let refuse: (error: Error) => void = () => undefined;
		jest.mocked(appendActivity).mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
		recorder.record(entry("100000000000000001"), "commands");
		recorder.record(entry("100000000000000002"), "commands");

		const flushing = recorder.flush(logger);
		await Promise.resolve();
		recorder.forget("100000000000000001");
		let settled = false;
		const waited = recorder.settled().then(() => (settled = true));
		await new Promise((resolve) => setImmediate(resolve));
		expect(settled).toBe(false);

		refuse(new Error("down"));
		await Promise.all([flushing, waited]);

		expect(settled).toBe(true);
		expect(recorder.pending().map((kept) => kept.actorId)).toEqual(["100000000000000002"]);
	});
});

describe("what the audit trail records", () => {
	beforeEach(async () => {
		jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS });
		await activityRecorder.flush(logger);
		jest.mocked(appendActivity).mockReset().mockResolvedValue();
	});

	/** What the next flush writes. */
	async function written(): Promise<ActivityRecord[]> {
		await activityRecorder.flush(logger);
		return jest.mocked(appendActivity).mock.calls.flatMap(([batch]) => batch);
	}

	function latest(): ActivityRecord | undefined {
		return activityRecorder.pending().at(-1);
	}

	/** What somebody sent a developer command is what the owner needs to see, so `/eval`'s code is kept whole-ish. */
	it("records an owner-only command as one, with the code it was sent, even with commands switched off", async () => {
		jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS, commands: false });
		const code = "x".repeat(ACTIVITY_LIMITS.maxValue + 50);
		const interaction = createMockInteraction({ options: { code } });

		recordCommandActivity(interaction, evalLike, {
			surface: "slash",
			outcome: "refused",
			why: because("owner_only"),
			channelId: interaction.channelId,
		});

		expect(await written()).toEqual([
			expect.objectContaining({
				developer: true,
				outcome: "refused",
				reason: "owner_only",
				name: "eval",
				options: [{ name: "code", value: code }],
			}),
		]);
	});

	it("never records an option the command does not log, such as /ask's question", () => {
		const interaction = createMockInteraction({ options: { question: "something private" } });

		recordCommandActivity(interaction, askLike, {
			surface: "slash",
			outcome: "ok",
			why: null,
			durationMs: 12,
			channelId: interaction.channelId,
		});

		expect(latest()?.options).toEqual([{ name: "question", value: null }]);
	});

	/** The rest of a custom ID is whatever its handler packed into it, which can be anything. */
	it("names a button by its handler and action, and never by what the rest of its ID carries", () => {
		const interaction = createMockInteraction();
		Object.assign(interaction, { customId: "casino:spin:slots:500", isModalSubmit: () => false, isButton: () => true });

		recordComponentActivity(interaction as never, { outcome: "ok", why: null, durationMs: 40 });

		expect(latest()).toMatchObject({ kind: "component", surface: "button", name: "casino · spin", outcome: "ok" });
	});

	/** What an `/ask` was told quotes the question, which the notice says is never kept. */
	it.each([
		["No article answers “is bob cheating on me”.", "No article answers [not kept]."],
		["No article answers **Is Bob cheat…**", "No article answers [not kept]"],
		["I looked for is bob cheating on me in the articles.", "I looked for [not kept] in the articles."],
		["Ask about one thing at a time, in `/ask`.", "Ask about one thing at a time, in /ask."],
	])("keeps what somebody was told, less what they typed: %s", (told, kept) => {
		const interaction = createMockInteraction({ options: { question: "Is Bob cheating on me" } });
		const why = because(null, told);

		recordCommandActivity(interaction, askLike, { surface: "slash", outcome: "refused", why, channelId: null });

		expect(latest()).toMatchObject({ reason: null, detail: kept });
		expect(latest()).not.toHaveProperty("reference");
	});

	/** The gap in a sentence the bot always says would show which word was typed. */
	it.each(["in", "plain text"])("leaves the bot's own sentence whole when %s was typed", (question) => {
		const why = because(null, "Ask in 3 to 100 characters of plain text.");

		recordCommandActivity(createMockInteraction({ options: { question } }), askLike, {
			surface: "slash",
			outcome: "refused",
			why,
			channelId: null,
		});

		expect(latest()).toMatchObject({ detail: why.detail });
	});

	it.each([
		["a typed amount", "money:set:dep", "0005,000", "You do not have [not kept] in your wallet."],
		["an amount the bot worked out", "money:dep:5000", null, "You do not have 5,000 in your wallet."],
	])("takes out %s only if somebody typed it", (_what, customId, typed, kept) => {
		const interaction = createMockInteraction();
		Object.assign(interaction, {
			customId,
			isModalSubmit: () => typed !== null,
			isButton: () => typed === null,
			isAnySelectMenu: () => false,
			fields: { fields: new Collection([["amount", { value: typed }]]) },
		});
		const why = because(null, "You do not have **5,000** in your wallet.");

		recordComponentActivity(interaction as never, { outcome: "refused", why });

		expect(latest()).toMatchObject({ detail: kept });
	});

	it("keeps nothing a form was given or a custom ID carries, by its ID or by its name", () => {
		const bob = createMockUser({ id: "300000000000000003", username: "bob" });
		const client = createMockClient({ users: { cache: new Collection([[bob.id, bob]]) } as never });
		const interaction = createMockInteraction({ overrides: { client: client as never } });
		Object.assign(interaction, {
			customId: `moderation:warn:${bob.id}`,
			isModalSubmit: () => true,
			isButton: () => false,
			fields: { fields: new Collection([["reason", { value: "he shouted at my sister all night long" }]]) },
		});
		const told =
			"**bob** (<@300000000000000003>) was warned in <#500000000000000005> already: shouted at my sister all night.\n" +
			"-# Each can be given 1 warning a minute.";

		recordComponentActivity(interaction as never, { outcome: "refused", why: because(null, told) });

		expect(latest()).toMatchObject({
			name: "moderation · warn",
			surface: "form",
			detail:
				"[not kept] ([not kept]) was warned in #general already: [not kept]. Each can be given 1 warning a minute.",
		});
	});

	/** Discord draws these; on the page and in the database they would be raw IDs and unix times. */
	it("writes out what only Discord draws, by name where the bot has one", () => {
		const bob = createMockUser({ id: "300000000000000003", username: "bob" });
		const client = createMockClient({ users: { cache: new Collection([[bob.id, bob]]) } as never });
		const interaction = createMockInteraction({ overrides: { client: client as never } });
		const told =
			"Claimed by <@300000000000000003>, not <@!300000000000000009>, in <#500000000000000005> for <@&600000000000000006>. " +
			"Try </ticket close:700000000000000001> <t:1700000000:R> <:wave:700000000000000002>";

		recordCommandActivity(interaction, evalLike, {
			surface: "slash",
			outcome: "refused",
			why: because(null, told),
			channelId: null,
		});

		expect(latest()?.detail).toBe(
			"Claimed by @bob, not @300000000000000009, in #general for @Staff. " +
				"Try /ticket close 14 November 2023 at 22:13 UTC :wave:",
		);
	});

	it("keeps no secret a message repeats, and cuts a long one", () => {
		const interaction = createMockInteraction({ options: { question: "x" } });
		const told = `The database at mongodb://root:hunter2@db/testify said no. ${"word ".repeat(200)}`;

		recordCommandActivity(interaction, askLike, {
			surface: "slash",
			outcome: "refused",
			why: because(null, told),
			channelId: CHANNEL_ID,
		});

		expect(latest()?.detail).not.toContain("hunter2");
		expect(latest()?.detail).toHaveLength(ACTIVITY_LIMITS.maxDetail);
	});

	it("records an owner-console action whatever the switches say, and a server's change only with its switch on", async () => {
		jest.mocked(getActivitySettings).mockResolvedValue({ ...ACTIVITY_DEFAULTS, dashboard: false });
		const change = { actorId: "200000000000000002", actorTag: "owner", action: "control.pause", summary: "Paused" };

		recordDashboardActivity({ ...change, guildId: "900000000000000001" });
		recordDashboardActivity({ ...change, guildId: null });

		expect(await written()).toEqual([expect.objectContaining({ kind: "console", name: "control.pause" })]);
	});
});
