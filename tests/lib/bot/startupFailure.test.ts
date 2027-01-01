import { DiscordAPIError, HTTPError } from "discord.js";
import { EnvError } from "@config/env";
import { SetupError } from "@core/errors";
import { painter, visibleWidth } from "@core/terminal";
import {
	explainStartupFailure,
	FATAL_CLOSE_CODES,
	logStartupFailure,
	startupFailureLines,
} from "@lib/bot/startupFailure.util";
import { FAKE } from "@tests/helpers/support";

const plain = painter(false);

function apiError(code: number, status: number): DiscordAPIError {
	return new DiscordAPIError({ code, message: "x" }, code, status, "PUT", "/applications", {});
}

describe("explainStartupFailure", () => {
	const noFile = { name: ".env", path: "/bot/.env", exists: false } as const;
	const missing = new EnvError(noFile, [
		{ key: "DISCORD_TOKEN", missing: true, message: "is not set" },
		{ key: "DISCORD_CLIENT_ID", missing: true, message: "is not set" },
		{ key: "DISCORD_OWNER_IDS", missing: true, message: "is not set" },
		{ key: "MONGODB_URI", missing: true, message: "is not set" },
	]);

	/** The old report printed zod's "expected string, received undefined", twice, with a stack. */
	it("names each unset value and where to find it, with no stack", () => {
		const failure = explainStartupFailure(missing, plain);
		const text = failure.lines.join("\n");

		expect(failure.stack).toBeUndefined();
		expect(text).toContain("There is no .env file yet");
		expect(text).toMatch(/DISCORD_TOKEN\s+is not set\n\s+↳ Developer Portal/);
		expect(text).toContain("npm run setup");
	});

	it("does not ask for a file when the host sets the variables itself", () => {
		const wrong = new EnvError(noFile, [
			{ key: "DISCORD_CLIENT_ID", missing: false, message: "should be a Discord ID (17-20 digits)" },
		]);
		const text = explainStartupFailure(wrong, plain).lines.join("\n");

		expect(text).toMatch(/DISCORD_CLIENT_ID\s+should be a Discord ID/);
		expect(text).toContain("your host's variables");
		expect(text).not.toMatch(/no .env file|npm run setup/);
	});

	it("points a development bot at its own file and setup command", () => {
		const dev = new EnvError({ name: ".env.development", path: "/bot/.env.development", exists: true }, []);

		expect(explainStartupFailure(dev, plain).lines.join("\n")).toContain("npm run setup -- --dev");
	});

	it("reads Discord's refusals as the setting that caused them", () => {
		expect(explainStartupFailure(apiError(0, 401), plain).title).toMatch(/token/i);
		for (const wrongApplication of [apiError(10002, 404), apiError(20012, 403)]) {
			expect(explainStartupFailure(wrongApplication, plain).lines.join(" ")).toContain("DISCORD_CLIENT_ID");
		}
		expect(explainStartupFailure(apiError(50001, 403), plain).lines.join(" ")).toContain("DISCORD_DEV_GUILD_ID");
	});

	/** A firewall answering in Discord's place was reported as a bug in the bot, with a stack. */
	it("reads a reply that did not come from Discord as Discord being unreachable", () => {
		const blocked = new DiscordAPIError(new ArrayBuffer(0) as never, undefined as never, 403, "PUT", "/x", {});
		const failure = explainStartupFailure(blocked, plain);

		expect(failure.title).toBe("Discord could not be reached");
		expect(failure.lines.join(" ")).toContain("403");
		expect(failure.stack).toBeUndefined();
	});

	it("blames Discord for its own server errors", () => {
		const failure = explainStartupFailure(new HTTPError(503, "Service Unavailable", "PUT", "/x", {}), plain);

		expect(failure.title).toBe("Discord is having problems");
		expect(failure.lines.join(" ")).toContain("503");
	});

	it("keeps the stack for anything it does not recognise, because that is a bug", () => {
		const failure = explainStartupFailure(new TypeError("boom\ntwice"), plain);

		expect(failure.stack).toContain("TypeError: boom");
		expect(failure.lines.slice(0, 2)).toEqual(["boom", "twice"]);
	});
});

describe("every explanation", () => {
	const known = [
		apiError(0, 401),
		apiError(10002, 404),
		apiError(50001, 403),
		new DiscordAPIError(new ArrayBuffer(0) as never, undefined as never, 403, "PUT", "/x", {}),
		new HTTPError(503, "Service Unavailable", "PUT", "/x", {}),
		Object.assign(new Error("connect"), { code: "UND_ERR_CONNECT_TIMEOUT" }),
		new EnvError({ name: ".env", path: "/bot/.env", exists: true }, [
			{
				key: "DISABLED_FEATURES",
				missing: false,
				message: `names musik. ${"The features are: music, economy, ".repeat(8)}`,
			},
		]),
	];

	it("fits an 80-column terminal once boxed", () => {
		for (const error of known) {
			for (const line of startupFailureLines(explainStartupFailure(error, plain), plain)) {
				expect(visibleWidth(line)).toBeLessThanOrEqual(80);
			}
		}
	});
	/** Whatever start-up prints stays in a host's logs, and a driver's message or a stack can quote a secret. */
	it("prints no secret a message or a stack quotes", () => {
		const failures = [
			new SetupError(`Could not connect to MongoDB: Invalid URL: ${FAKE.mongoUri}`),
			new TypeError(`Bot ${FAKE.discordToken} was refused`),
		];

		for (const error of failures) {
			const printed = startupFailureLines(explainStartupFailure(error, plain), plain).join("\n");
			expect(printed).toContain("[redacted]");
			expect(printed).not.toContain(FAKE.databasePassword);
			expect(printed).not.toContain(FAKE.discordToken);
		}
	});
});

describe("logStartupFailure", () => {
	it("says the whole explanation in one entry, for a host that files each line apart", () => {
		const fatal = jest.fn();

		logStartupFailure(explainStartupFailure(apiError(0, 401), plain), { fatal });

		expect(fatal).toHaveBeenCalledTimes(1);
		const message = String(fatal.mock.calls[0]?.[1]);
		expect(message).toContain("DISCORD_TOKEN");
		expect(message).not.toContain("\n");

		logStartupFailure(explainStartupFailure(new Error("It broke"), plain), { fatal });
		expect(fatal.mock.calls[1]?.[1]).toContain("starting. It broke. This looks like a bug");
	});
});

describe("FATAL_CLOSE_CODES", () => {
	/** Without the intents Discord closes the gateway with 4014, and the bot used to sit there never becoming ready. */
	it("says which intents to switch on", () => {
		expect(FATAL_CLOSE_CODES[4014]?.lines.join("\n")).toMatch(/Server Members Intent[\s\S]*Message Content Intent/);
	});
});
