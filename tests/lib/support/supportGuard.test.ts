import { secretValues } from "@config/env";
import { fillPlaceholders } from "@lib/support/supportArticles.util";
import { findLeak } from "@lib/support/supportGuard.util";
import { FAKE, FAKE_ENV, realEntries } from "@tests/helpers/support";

const ENV = FAKE_ENV;

describe("secretValues", () => {
	it("holds every secret value, and the password inside the database address on its own", () => {
		const secrets = secretValues(ENV);

		expect(secrets).toEqual(
			expect.arrayContaining([ENV.DISCORD_TOKEN, ENV.DISCORD_CLIENT_SECRET, ENV.MONGODB_URI, FAKE.databasePassword]),
		);
	});

	it("leaves out a value too short to be worth matching, so a short username cannot censor ordinary words", () => {
		expect(secretValues({ ...ENV, MONGODB_URI: "mongodb://bot:pw@localhost/testify" })).not.toContain("pw");
	});
});

describe("findLeak", () => {
	const secrets = secretValues(ENV);

	it("passes ordinary help text", () => {
		expect(findLeak("Run `/levelling setup` and choose **Rewards**. The prefix is t?.", secrets)).toBeNull();
	});

	it("names the rule each kind of leak breaks", () => {
		const leaks: [rule: string, text: string][] = [
			["secret", `the password is ${FAKE.databasePassword}`],
			["discord-token", `token: ${FAKE.otherDiscordToken}`],
			["credentials-in-url", "connect with mongodb://admin:letmein@db.internal/x"],
			["api-key", `use ${FAKE.otherAnthropicKey}`],
			["api-key", `a ${FAKE.githubToken} token`],
			// The collector inside the bot makes its keys at run time, so no setting holds them for the list above.
			["api-key", `the key is ${FAKE.shardlensKey}`],
			["private-key", FAKE.privateKey],
			["email", "write to someone@example.com"],
			["discord-id", "the owner is 123456789012345678"],
			["ip-address", "it runs on 10.0.0.12"],
			["env-name", "set DISCORD_TOKEN first"],
			["env-name", "turn on DASHBOARD_ENABLED"],
			["env-file", "open your .env and"],
			["file-path", "logs are in /home/bot/testify"],
		];

		expect(leaks.map(([, text]) => findLeak(text, secrets))).toEqual(leaks.map(([rule]) => rule));
	});

	/** The rule name is what gets logged, so it must never be the value that matched. */
	it("names the rule rather than the value", () => {
		expect(findLeak(`x ${ENV.DISCORD_CLIENT_SECRET} y`, secrets)).toBe("secret");
	});
});

/** Every article and command page, as a reader would receive it, has to pass, or it is refused at start-up. */
describe("the real help corpus", () => {
	const entries = realEntries();
	const context = { bot: "Testify", prefix: "t?", repository: "https://github.com/Kkkermit/Testify" };

	it("has articles and command pages to check", () => {
		expect(entries.filter((entry) => entry.kind === "article").length).toBeGreaterThan(20);
		expect(entries.filter((entry) => entry.kind === "command").length).toBeGreaterThan(40);
	});

	it("holds nothing secret or personal in any article or command page", () => {
		const leaks = entries.flatMap((entry) => {
			const text = fillPlaceholders(`${entry.title}\n${entry.keywords.join(" ")}\n${entry.body}`, context);
			const rule = findLeak(text, secretValues(ENV));

			return rule === null ? [] : [`${entry.id}: ${rule}`];
		});

		expect(leaks).toEqual([]);
	});

	/** An owner command's page would name a control the reader cannot use, and advertise that it exists. */
	it("offers no owner command, and does offer the feedback ones members use", () => {
		const ids = entries.map((entry) => entry.id);

		expect(ids).not.toContain("command-eval");
		expect(ids).not.toContain("command-blacklist");
		expect(ids).toContain("command-bug-report");
	});
});
