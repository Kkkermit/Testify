import { runInNewContext } from "node:vm";
import { type APIEmbed, DiscordAPIError, MessageFlags } from "discord.js";
import mongoose from "mongoose";
import { isCategory } from "@config/categories";
import { noteAnswered } from "@core/answered";
import { refusalError } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { type Command, type CommandInput } from "@core/command";
import { runButton, runCommand, ServiceError, SetupError, toError, toldInPanel, UserFacingError } from "@core/errors";
import { createMockClient, createMockInteraction, GUILD_ID } from "@tests/helpers/mocks";
import { FAKE } from "@tests/helpers/support";

describe("runCommand", () => {
	const command = (run: NonNullable<Command["run"]>): Command => ({
		name: "demo",
		description: "d",
		category: "info",
		run,
	});

	/** A user's own mistake is not a bug, so it must not reach the logs as one. */
	it("does not log a UserFacingError as a failure", async () => {
		const client = createMockClient({ logger: { error: jest.fn() } } as never);

		await runCommand(
			createMockInteraction(),
			command(() => Promise.reject(new UserFacingError("nope"))),
			client,
		);

		expect(client.logger.error).not.toHaveBeenCalled();
	});

	/** "The problem has been logged" gave somebody reporting it nothing to point at. */
	it("gives the reader a reference that finds the failure in the log", async () => {
		const interaction = createMockInteraction();
		const client = createMockClient({ logger: { error: jest.fn() } } as never);

		const failure = new Error("boom");
		const outcome = await runCommand(
			interaction,
			command(() => Promise.reject(failure)),
			client,
		);

		const reference = /\*\*([0-9A-Z]{6})\*\*/.exec(JSON.stringify(interaction.sent))?.[1];
		expect(reference).toBeDefined();
		expect(client.logger.error).toHaveBeenCalledWith(expect.objectContaining({ reference }), expect.any(String));
		// The run log keeps the same reference, which is what links a failed run to its log lines.
		expect(outcome).toMatchObject({ outcome: "failed", why: { reason: "unexpected", reference }, error: failure });
	});

	it("says who ran a slow command, where and how long it took", async () => {
		const client = createMockClient({ logger: { warn: jest.fn() } } as never);
		const interaction = createMockInteraction();
		const clock = jest.spyOn(Date, "now").mockReturnValueOnce(0).mockReturnValue(6_100);

		await runCommand(
			interaction,
			command(() => Promise.resolve()),
			client,
		);
		clock.mockRestore();

		expect(client.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({ command: "demo", surface: "slash", guildId: GUILD_ID, durationMs: 6_100 }),
			expect.any(String),
		);
	});

	/** One joke command that sleeps between its lines marked the bot slow on the public status page for an hour. */
	it.each([
		["one everybody sees", {}],
		["a private one", { private: true }],
		["one that fails while it waits", { fails: true }],
	])(
		"times %s by its first answer, not by how long it then waits for players",
		async (_which, { fails, ...fields }: { fails?: boolean; private?: boolean }) => {
			const client = createMockClient({ logger: { warn: jest.fn(), error: jest.fn() } } as never);
			const clock = jest.spyOn(Date, "now").mockReturnValue(0);
			const waits = command((input) => {
				clock.mockReturnValue(300);
				noteAnswered(input);
				clock.mockReturnValue(60_000);
				noteAnswered(input);
				return fails === true ? Promise.reject(new Error("boom")) : Promise.resolve();
			});

			const { durationMs } = await runCommand(createMockInteraction(), { ...waits, ...fields }, client);
			clock.mockRestore();

			expect(durationMs).toBe(300);
			expect(client.logger.warn).not.toHaveBeenCalled();
		},
	);

	/** The apology and its reference reach a French reader in French, with the reference still the one in the log. */
	it("apologises in the reader's language", async () => {
		const interaction = createMockInteraction({ overrides: { locale: "fr" } as never });

		await runCommand(
			interaction,
			command(() => Promise.reject(new Error("boom"))),
			createMockClient({ logger: { error: jest.fn() } } as never),
		);

		const sent = JSON.stringify(interaction.sent);
		expect(sent).toContain("Ça n’a pas marché");
		expect(sent).toMatch(/pendant `\/demo`.*\*\*[0-9A-Z]{6}\*\*/);
	});

	/** A full database is no bug of the command's, and a reference per member would bury the one line that says so. */
	it("tells the reader the database is full instead of giving a bug reference", async () => {
		const interaction = createMockInteraction();
		const client = createMockClient({ logger: { error: jest.fn(), warn: jest.fn() } } as never);
		const full = new Error(
			"you are over your space quota, using 512 MB of 512 MB. Writes are blocked on your cluster.",
		);

		const outcome = await runCommand(
			interaction,
			command(() => Promise.reject(full)),
			client,
		);

		expect(JSON.stringify(interaction.sent)).toContain("database is full");
		expect(client.logger.error).not.toHaveBeenCalled();
		expect(outcome).toMatchObject({ outcome: "failed", why: { reason: "storage_full", reference: null }, error: full });
	});

	it.each([
		["no answer", new ServiceError("svc", new Error("ECONNREFUSED")), "warn", "It was svc, which did not answer."],
		[
			"a 503",
			new ServiceError("svc", new Error("HTTP 503"), 503),
			"warn",
			"It was svc, which answered with status 503.",
		],
		[
			"a refused key",
			new ServiceError("svc", new Error("HTTP 401"), 401),
			"error",
			"It was svc, which answered with status 401.",
		],
		[
			"an answer in another shape",
			new ServiceError("svc", new Error("Unexpected response shape"), 200),
			"error",
			"It was svc, which answered with status 200.",
		],
	] as const)(
		"logs %s from an outside service at the level its cause deserves",
		async (_what, failure, level, detail) => {
			const logger = { error: jest.fn(), warn: jest.fn() };

			const { why } = await runCommand(
				createMockInteraction(),
				command(() => Promise.reject(failure)),
				createMockClient({ logger } as never),
			);

			expect(logger.error).toHaveBeenCalledTimes(level === "error" ? 1 : 0);
			expect(logger.warn).toHaveBeenCalledTimes(level === "warn" ? 1 : 0);
			expect(why).toEqual({ reason: level === "warn" ? "service_down" : "service_refused", detail, reference: null });
		},
	);

	/** A refusal is the reader's to fix and is never logged as a failure, so it has no reference to follow. */
	it("returns no reference for a failure that was not logged as a bug", async () => {
		const client = createMockClient({ logger: { error: jest.fn() } } as never);

		const refusal = new UserFacingError("You need 500 more coins.");
		const outcome = await runCommand(
			createMockInteraction(),
			command(() => Promise.reject(refusal)),
			client,
		);

		expect(outcome).toMatchObject({
			outcome: "refused",
			why: { reason: null, detail: "You need 500 more coins.", reference: null },
			error: refusal,
		});
	});

	it.each([
		["setup", new SetupError("Suggestions are not configured.")],
		["database_down", new mongoose.Error("Operation `reminders.find()` buffering timed out after 10000ms")],
		["interaction_closed", new DiscordAPIError({ message: "x", code: 10062 }, 10062, 404, "POST", "u", {})],
	] as const)("ends with %s when that is what stopped it", async (reason, failure) => {
		const client = createMockClient({ logger: { error: jest.fn(), warn: jest.fn(), debug: jest.fn() } } as never);
		const run = command(() => Promise.reject(failure));

		expect(await runCommand(createMockInteraction(), run, client)).toMatchObject({
			outcome: "failed",
			why: { reason, reference: null },
		});
	});

	it("answers privately when nothing has been sent yet", async () => {
		const interaction = createMockInteraction();

		await runCommand(
			interaction,
			command(() => Promise.reject(new UserFacingError("nope"))),
			createMockClient(),
		);

		expect(interaction.reply).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));
	});

	it("sends a gate's refusal as the gate words it, and nothing for one the panel already shows", async () => {
		const failure = {
			title: "You are blocked",
			message: "Ask the owner.",
			fields: [{ name: "Reason", value: "Spam" }],
		};
		const press = async (error: Error) => {
			const interaction = createMockInteraction();
			const ending = await runButton(interaction as never, () => Promise.reject(error), createMockClient(), "board");
			return { ending, sent: jest.mocked(interaction.reply).mock.calls };
		};

		const gate = await press(refusalError({ failure, reason: "blacklisted", detail: null }));
		const panel = await press(toldInPanel("Admin is out of reach."));

		expect(JSON.stringify(gate.sent)).toContain('"title":"You are blocked"');
		expect(gate.ending).toMatchObject({ outcome: "refused", why: { reason: "blacklisted" } });
		expect(panel.sent).toEqual([]);
		expect(panel.ending).toMatchObject({ outcome: "refused", why: { detail: "Admin is out of reach." } });
	});

	/** Editing a public "thinking…" put the error in front of the whole channel. */
	it("swaps a public deferral for a private follow-up", async () => {
		const deleteReply = jest.fn(() => Promise.resolve());
		const interaction = createMockInteraction({ overrides: { deferred: true, ephemeral: false, deleteReply } });

		await runCommand(
			interaction,
			command(() => Promise.reject(new UserFacingError("nope"))),
			createMockClient(),
		);

		expect(deleteReply).toHaveBeenCalled();
		expect(interaction.editReply).not.toHaveBeenCalled();
		expect(interaction.followUp).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));
	});

	/** A button's deferred update edits the message itself, so an edit would have put the error over the board. */
	it("leaves a button's message alone and follows up privately", async () => {
		const deleteReply = jest.fn(() => Promise.resolve());
		const interaction = createMockInteraction({ overrides: { deferred: true, ephemeral: null, deleteReply } });

		await runButton(interaction as never, () => Promise.reject(new Error("boom")), createMockClient(), "board");

		expect(deleteReply).not.toHaveBeenCalled();
		expect(interaction.editReply).not.toHaveBeenCalled();
		expect(interaction.followUp).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));
	});

	it("uses a prefix command's self-clearing reply, since a message cannot be private", async () => {
		const replyBriefly = jest.fn(() => Promise.resolve());
		const interaction = createMockInteraction({ overrides: { replyBriefly } as never });

		await runCommand(
			interaction,
			command(() => Promise.reject(new UserFacingError("nope"))),
			createMockClient(),
		);

		expect(replyBriefly).toHaveBeenCalled();
		expect(interaction.reply).not.toHaveBeenCalled();
	});

	/** An expired interaction must not turn one failure into an unhandled rejection on top of it. */
	it("swallows a failure to deliver the apology", async () => {
		// Replaced after construction, since a rejecting stub cannot satisfy every overload of `reply`.
		const interaction = createMockInteraction();
		(interaction as { reply: unknown }).reply = jest.fn(() => Promise.reject(new Error("Unknown interaction")));
		const client = createMockClient({ logger: { error: jest.fn() } } as never);

		// A failure rather than a throw: the command did fail, and saying so is what lets a caller count it.
		await expect(
			runCommand(
				interaction as unknown as CommandInput,
				command(() => Promise.reject(new Error("boom"))),
				client,
			),
		).resolves.toMatchObject({ outcome: "failed" });
	});
});

describe("the error channel", () => {
	function clientWithChannel(send: jest.Mock, channelId: string | undefined): TestifyClient {
		return createMockClient({
			env: { DISCORD_OWNER_IDS: [], ...(channelId !== undefined ? { CHANNEL_ERROR_LOG: channelId } : {}) },
			logger: { error: jest.fn(), warn: jest.fn() },
			channels: {
				fetch: jest.fn(() => Promise.resolve({ isTextBased: () => true, isSendable: () => true, send })),
			},
		} as never);
	}

	const boom = (): Promise<void> => Promise.reject(new Error("boom"));
	const command = { name: "demo", description: "d", category: "info" as const, run: boom };

	it("names the button and its custom ID when a button failed", async () => {
		const send = jest.fn((_payload: unknown) => Promise.resolve({}));
		const interaction = createMockInteraction({ overrides: { customId: "shop:buy:1" } as never });

		await runButton(interaction as never, boom, clientWithChannel(send, "123"), "shop");

		const built = (send.mock.calls[0]?.[0] as { embeds: { toJSON(): APIEmbed }[] }).embeds[0]!.toJSON();
		expect(built.title).toBe("❌ Button failed · shop");
		expect(JSON.stringify(built.fields)).toContain("shop:buy:1");
	});

	/** The post waited for Discord's rate limit in a burst of failures, and the reader's three seconds ran out behind it. */
	it("answers the reader before it posts to the error channel", async () => {
		const interaction = createMockInteraction();
		const answeredFirst: boolean[] = [];
		const send = jest.fn(() => Promise.resolve(void answeredFirst.push(interaction.sent.length > 0)));

		await runCommand(interaction, command, clientWithChannel(send, "123"));

		expect(answeredFirst).toEqual([true]);
	});

	/** The channel is read in Discord, often by more people than the owners, so a secret in an error stays out of it. */
	it("posts no secret the error's message or stack carries", async () => {
		const send = jest.fn((_payload: unknown) => Promise.resolve({}));
		const leaky = { ...command, run: () => Promise.reject(new Error(`could not reach ${FAKE.mongoUri}`)) };

		await runCommand(createMockInteraction(), leaky, clientWithChannel(send, "123"));

		const built = JSON.stringify((send.mock.calls[0]?.[0] as { embeds: { toJSON(): APIEmbed }[] }).embeds[0]!.toJSON());
		expect(built).toContain("could not reach");
		expect(built).not.toContain(FAKE.databasePassword);
	});

	it("warns rather than throwing when the channel cannot be reached", async () => {
		const send = jest.fn(() => Promise.reject(new Error("Missing Access")));
		const client = clientWithChannel(send, "123");

		await expect(
			runCommand(createMockInteraction() as unknown as CommandInput, command, client),
		).resolves.toMatchObject({ outcome: "failed" });
		expect(client.logger.warn).toHaveBeenCalled();
	});
});

/** It runs inside every catch-all handler, so a BigInt or a cycle that made it throw escaped the handler too. */
describe("toError", () => {
	it("turns anything thrown into an Error without throwing itself", () => {
		const cyclic: Record<string, unknown> = {};
		cyclic.self = cyclic;
		const thrown = [new Error("kept"), "text", 7, 1n, undefined, { code: 1 }, cyclic, { big: 2n }];

		expect(thrown.map((value) => toError(value).message)).toEqual([
			"kept",
			"text",
			"7",
			"1",
			"undefined",
			'{"code":1}',
			"[object Object]",
			"[object Object]",
		]);
	});

	it("keeps an error thrown in another context", () => {
		expect(toError(runInNewContext("new TypeError('not a function')")).message).toBe("not a function");
	});
});

/** `in` reads the prototype too, so a command filed under "constructor" passed as a category. */
describe("isCategory", () => {
	it("accepts the categories and nothing an object inherits", () => {
		expect(["fun", "owner", "constructor", "toString", "hasOwnProperty"].filter(isCategory)).toEqual(["fun", "owner"]);
	});
});
