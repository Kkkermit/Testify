import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Env, EnvError, envFile, loadEnv, resetEnv, secretValues } from "@config/env";

const VALID = {
	DISCORD_TOKEN: "a-token",
	DISCORD_CLIENT_ID: "123456789012345678",
	DISCORD_OWNER_IDS: "111111111111111111",
	MONGODB_URI: "mongodb://localhost/testify",
};

function setEnv(values: Record<string, string | undefined>): void {
	for (const key of Object.keys(process.env)) {
		const owned = ["DISCORD_", "CHANNEL_", "DASHBOARD_", "SHARDLENS_"].some((prefix) => key.startsWith(prefix));
		if (owned || key === "MONGODB_URI") delete process.env[key];
	}
	for (const [key, value] of Object.entries(values)) {
		if (value !== undefined) process.env[key] = value;
	}
	resetEnv();
}

/** What the start-up box lists, or nothing when the settings are good. */
function problems(): string[] {
	try {
		loadEnv();
		return [];
	} catch (error) {
		return error instanceof EnvError ? error.problems.map((problem) => `${problem.key} ${problem.message}`) : [];
	}
}

describe("loadEnv", () => {
	const original = { ...process.env };

	afterEach(() => {
		process.env = { ...original };
		resetEnv();
	});

	it("accepts the four required settings", () => {
		setEnv(VALID);
		const env = loadEnv();

		expect(env.DISCORD_TOKEN).toBe("a-token");
		expect(env.DISCORD_OWNER_IDS).toEqual(["111111111111111111"]);
		expect(env.LOG_LEVEL).toBe("info");
	});

	/** A misspelt name would switch nothing off, so every unknown one is refused beside the real names. */
	it("reads the features to switch off in any case, and refuses a name the bot does not have", () => {
		setEnv({ ...VALID, DISABLED_FEATURES: " Music, casino ," });
		expect(loadEnv().DISABLED_FEATURES).toEqual(["music", "casino"]);

		setEnv({ ...VALID, DISABLED_FEATURES: "musik,casino" });
		expect(() => loadEnv()).toThrow(/DISABLED_FEATURES names musik, which this bot does not have[\s\S]*music, economy/);

		setEnv({ ...VALID, DISABLED_FEATURES: "" });
		expect(loadEnv().DISABLED_FEATURES).toEqual([]);
	});

	it("splits several owner IDs", () => {
		setEnv({ ...VALID, DISCORD_OWNER_IDS: "111111111111111111, 222222222222222222" });
		expect(loadEnv().DISCORD_OWNER_IDS).toEqual(["111111111111111111", "222222222222222222"]);
	});

	/** A wrong entry in the list was reported as an unset variable, which sent the host looking for a line already there. */
	it("says what is wrong with one owner ID rather than that the variable is not set", () => {
		setEnv({ ...VALID, DISCORD_OWNER_IDS: "111111111111111111, not-an-id, nor-this" });
		expect(problems()).toEqual(["DISCORD_OWNER_IDS should be a Discord ID (17-20 digits)"]);
	});

	/** A password manager's curly quotes reached Discord as a broken header, and the start-up called it a bug. */
	it("refuses a token or a connection string with something pasted around it", () => {
		for (const token of ["\u201ca-token\u201d", "'a-token'", "Bot a-token", "a-token\n"]) {
			setEnv({ ...VALID, DISCORD_TOKEN: token });
			expect(problems()).toEqual(["DISCORD_TOKEN should be the token alone, with no spaces or quotes"]);
		}
		for (const uri of ["localhost:27017/x", "mongodb+srv://me:<db_password>@c.example.net/"]) {
			setEnv({ ...VALID, MONGODB_URI: uri });
			expect(problems()).toEqual([expect.stringMatching(/^MONGODB_URI (should start with|still has)/)]);
		}
	});

	/** Zod's "expected one of" and "Too small" went to the person setting the bot up, and a bad address ended in a stack. */
	it("says in plain words what each kind of value should be", () => {
		setEnv({
			...VALID,
			LOG_LEVEL: "loud",
			DASHBOARD_ENABLED: "yes",
			DASHBOARD_PORT: "0",
			DASHBOARD_SESSION_TTL_DAYS: "1.5",
			DASHBOARD_BASE_URL: "nope",
		});

		expect(problems()).toEqual([
			"LOG_LEVEL should be trace, debug, info, warn, error or fatal",
			"DASHBOARD_ENABLED should be true or false",
			"DASHBOARD_BASE_URL should be a web address, starting with http:// or https://",
			"DASHBOARD_PORT should be 1 or more",
			"DASHBOARD_SESSION_TTL_DAYS should be a whole number",
		]);
	});

	it("names every missing setting at once", () => {
		setEnv({ DISCORD_TOKEN: "a-token" });
		expect(() => loadEnv()).toThrow(/DISCORD_CLIENT_ID[\s\S]*MONGODB_URI/);
	});

	it("rejects an ID that is not a Discord snowflake", () => {
		setEnv({ ...VALID, DISCORD_CLIENT_ID: "nope" });
		expect(() => loadEnv()).toThrow(/DISCORD_CLIENT_ID/);
	});

	/** `.env.example` ships every optional key present but blank, which is an empty string rather than an absent one. */
	it("treats a blank optional setting as unset", () => {
		setEnv({
			...VALID,
			DISCORD_DEV_GUILD_ID: "",
			LOG_LEVEL: "",
			CHANNEL_ERROR_LOG: "",
			CHANNEL_GUILD_LOG: "",
			CHANNEL_DM_LOG: "",
			CHANNEL_SLASH_COMMAND_LOG: "",
			CHANNEL_PREFIX_COMMAND_LOG: "",
			CHANNEL_BUG_REPORT_LOG: "",
			CHANNEL_SUGGESTION_LOG: "",
			CHANNEL_EVAL_LOG: "",
		});

		const env = loadEnv();

		expect(env.DISCORD_DEV_GUILD_ID).toBeUndefined();
		expect(env.CHANNEL_ERROR_LOG).toBeUndefined();
		expect(env.LOG_LEVEL).toBe("info");
	});

	it("counts whitespace as blank too", () => {
		setEnv({ ...VALID, DISCORD_DEV_GUILD_ID: "   " });
		expect(loadEnv().DISCORD_DEV_GUILD_ID).toBeUndefined();
	});

	it("still rejects an optional setting filled in wrongly", () => {
		setEnv({ ...VALID, DISCORD_DEV_GUILD_ID: "not-an-id" });
		expect(() => loadEnv()).toThrow(/DISCORD_DEV_GUILD_ID/);
	});

	/** The key becomes a file name on the site and goes into IndexNow's request, so it is held to what IndexNow accepts. */
	it("takes an IndexNow key of 8 to 128 letters, digits or dashes, and refuses anything else", () => {
		const refused = ["short1", "a".repeat(129), "with space1", "../../etc/passwd", "key.txt.key"].filter((key) => {
			setEnv({ ...VALID, INDEXNOW_KEY: key });
			try {
				loadEnv();
				return false;
			} catch {
				return true;
			}
		});
		setEnv({ ...VALID, INDEXNOW_KEY: "3f1c-9b2e-Key0" });

		expect(refused).toHaveLength(5);
		expect(loadEnv().INDEXNOW_KEY).toBe("3f1c-9b2e-Key0");
	});

	it("still rejects a required setting left blank", () => {
		setEnv({ ...VALID, DISCORD_TOKEN: "" });
		expect(() => loadEnv()).toThrow(/DISCORD_TOKEN/);
	});

	it("caches, so the file is read once", () => {
		setEnv(VALID);
		expect(loadEnv()).toBe(loadEnv());
	});
});

describe("the dashboard settings", () => {
	const original = { ...process.env };

	afterEach(() => {
		process.env = { ...original };
		resetEnv();
	});

	it("is off unless it is asked for, so a bot-only install needs none of the rest", () => {
		setEnv(VALID);
		const env = loadEnv();

		expect(env.DASHBOARD_ENABLED).toBe(false);
		expect(env.DISCORD_CLIENT_SECRET).toBeUndefined();
	});

	/** Both network defaults sit on the safe side: bound to loopback, and no proxy trusted. */
	it("defaults to the safe side of both choices that are silent when wrong", () => {
		setEnv(VALID);
		const env = loadEnv();

		expect(env.DASHBOARD_BIND).toBe("127.0.0.1");
		expect(env.DASHBOARD_TRUST_PROXY).toBe(false);
	});

	/** `z.coerce.boolean()` reads the string "false" as true, which would turn the switch into an on switch. */
	it("reads the word false as false", () => {
		setEnv({ ...VALID, DASHBOARD_ENABLED: "false", DASHBOARD_TRUST_PROXY: "false" });
		const env = loadEnv();

		expect(env.DASHBOARD_ENABLED).toBe(false);
		expect(env.DASHBOARD_TRUST_PROXY).toBe(false);
	});

	it("names all three missing secrets at once rather than one per attempt", () => {
		setEnv({ ...VALID, DASHBOARD_ENABLED: "true" });

		expect(() => loadEnv()).toThrow(/DISCORD_CLIENT_SECRET[\s\S]*DASHBOARD_BASE_URL[\s\S]*DASHBOARD_SESSION_SECRET/);
	});

	/** A short secret is a guessable key for the OAuth tokens it encrypts. */
	it("refuses a session secret too short to be a key", () => {
		setEnv({
			...VALID,
			DASHBOARD_ENABLED: "true",
			DISCORD_CLIENT_SECRET: "a-secret",
			DASHBOARD_BASE_URL: "https://dash.example.com",
			DASHBOARD_SESSION_SECRET: "tooshort",
		});

		expect(() => loadEnv()).toThrow(/DASHBOARD_SESSION_SECRET/);
	});

	/**
	 * The address is written into every page's canonical link, the sitemap, Discord's buttons and the OAuth redirect, so
	 * a login in it would be published to everybody and a script address would be a link nobody should follow.
	 */
	it("refuses a dashboard address that is not a plain web address, and names it", () => {
		const dashboard = {
			...VALID,
			DASHBOARD_ENABLED: "true",
			DISCORD_CLIENT_SECRET: "a-secret",
			DASHBOARD_SESSION_SECRET: "a".repeat(32),
		};
		const refused = [
			"javascript:alert(1)",
			"file:///etc/passwd",
			["https://admin", "pass-word@dash.example.com"].join(":"),
			"https://admin@dash.example.com",
			"https://dash.example.com/?next=/owner",
			"https://dash.example.com/#top",
			'https://dash.example.com/"><script>',
		];

		for (const address of refused) {
			setEnv({ ...dashboard, DASHBOARD_BASE_URL: address });
			expect(() => loadEnv()).toThrow(/DASHBOARD_BASE_URL/);
		}
		setEnv({ ...dashboard, DASHBOARD_BASE_URL: ["https://admin", "pass-word@dash.example.com"].join(":") });
		expect(() => loadEnv()).not.toThrow(/pass-word/);

		for (const address of ["https://dash.example.com", "http://localhost:5174/", "https://example.com/testify"]) {
			setEnv({ ...dashboard, DASHBOARD_BASE_URL: address });
			expect(loadEnv().DASHBOARD_BASE_URL).toBe(address);
		}
	});

	it("accepts a complete dashboard configuration", () => {
		setEnv({
			...VALID,
			DASHBOARD_ENABLED: "true",
			DISCORD_CLIENT_SECRET: "a-secret",
			DASHBOARD_BASE_URL: "https://dash.example.com",
			DASHBOARD_SESSION_SECRET: "a".repeat(32),
		});

		expect(loadEnv().DASHBOARD_ENABLED).toBe(true);
	});
});

describe("the Shardlens settings", () => {
	const original = { ...process.env };
	const KEY = "slk_ingest_abcdefghijklmnopqrstuvwxyz0123456789";

	afterEach(() => {
		process.env = { ...original };
		resetEnv();
	});

	it("is off with nothing set", () => {
		setEnv(VALID);

		expect(loadEnv().SHARDLENS_URL).toBeUndefined();
	});

	/** The SDK checks its own settings and warns, so nothing about Shardlens may stop the bot starting. */
	it("starts with any Shardlens settings, however wrong, alone or together", () => {
		const read = "slk_read_abcdefghijklmnopqrstuvwxyz0123456789";
		const cases = [
			{ SHARDLENS_URL: "http://stats.example.com" },
			{ SHARDLENS_URL: "not an address", SHARDLENS_INGEST_KEY: read },
			{ SHARDLENS_INGEST_KEY: "wrong" },
			{ SHARDLENS_READ_KEY: read },
			{ SHARDLENS_ACTIVITY_KEY: "slk_read_not_an_activity_key" },
			{ SHARDLENS_RAW_RETENTION_DAYS: "forever" },
			{ SHARDLENS_SETTINGS_KEY: "short" },
		];

		for (const settings of cases) {
			setEnv({ ...VALID, ...settings });
			expect(() => loadEnv()).not.toThrow();
		}
	});

	it("accepts a complete configuration", () => {
		setEnv({ ...VALID, SHARDLENS_URL: "https://stats.example.com", SHARDLENS_INGEST_KEY: KEY });
		expect(loadEnv().SHARDLENS_INGEST_KEY).toBe(KEY);
	});

	/** The collector reads its settings key from the environment when not handed one, so only env.ts may hold it. */
	it("takes the settings key out of the environment once it has read it", () => {
		const key = Buffer.alloc(32, 9).toString("base64");
		setEnv({ ...VALID, SHARDLENS_SETTINGS_KEY: key });

		expect(loadEnv().SHARDLENS_SETTINGS_KEY).toBe(key);
		expect(process.env.SHARDLENS_SETTINGS_KEY).toBeUndefined();
	});
});

describe("envFile", () => {
	const original = process.env.NODE_ENV;

	afterEach(() => {
		process.env.NODE_ENV = original;
	});

	it("follows NODE_ENV when no file is named", () => {
		process.env.NODE_ENV = "development";
		expect(envFile().name).toBe(".env.development");

		process.env.NODE_ENV = "production";
		expect(envFile().name).toBe(".env");
	});

	/** `npm run db:wipe` picks a file by what was chosen, not by whatever NODE_ENV the shell happens to hold. */
	it("returns the file it is asked for, whatever NODE_ENV says", () => {
		process.env.NODE_ENV = "production";

		expect(envFile(".env.development")).toMatchObject({
			name: ".env.development",
			path: resolve(process.cwd(), ".env.development"),
		});
	});
});

/** The `dev` script sets `NODE_ENV`, or it starts the production bot. */
describe("the dev script", () => {
	const { scripts } = JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8")) as {
		scripts: Record<string, string>;
	};

	it("sets NODE_ENV=development, so npm run dev reads .env.development", () => {
		expect(scripts.dev).toMatch(/NODE_ENV=development/);
	});

	it("does not set NODE_ENV=development anywhere in start, which must read .env", () => {
		expect(scripts.start).not.toMatch(/NODE_ENV=development/);
	});
});

describe("secretValues", () => {
	const password = ["hunter2", "hunter2"].join("");
	const env = {
		DISCORD_TOKEN: "discord-token-value",
		DISCORD_CLIENT_SECRET: "client-secret-value",
		DASHBOARD_SESSION_SECRET: "s".repeat(40),
		MONGODB_URI: `mongodb://testify:${password}@localhost/testify`,
		SUPPORT_AI_API_KEY: "support-key-value",
		SITE_GITHUB_TOKEN: "github-token-value",
		SHARDLENS_INGEST_KEY: "ingest-key-value",
		SHARDLENS_READ_KEY: "read-key-value",
		SHARDLENS_ACTIVITY_KEY: "activity-key-value",
		SHARDLENS_AUDIT_KEY: "a".repeat(44),
		SHARDLENS_SETTINGS_KEY: "b".repeat(44),
		DASHBOARD_BIND: "127.0.0.1",
	} as Env;

	it("finds the database's login in a string naming several hosts", () => {
		const uri = `mongodb://testify:${encodeURIComponent("p@ss/word")}@one:27017,two:27017/testify`;

		expect(secretValues({ ...env, MONGODB_URI: uri })).toContain("p@ss/word");
	});

	/** `/eval`, the logs and the support assistant all hide these, so one missing here is shown by all three. */
	it("holds every secret the bot is configured with, and the database's password on its own", () => {
		const secrets = secretValues(env);

		for (const key of [
			"DISCORD_TOKEN",
			"DISCORD_CLIENT_SECRET",
			"DASHBOARD_SESSION_SECRET",
			"MONGODB_URI",
			"SUPPORT_AI_API_KEY",
			"SITE_GITHUB_TOKEN",
			"SHARDLENS_INGEST_KEY",
			"SHARDLENS_READ_KEY",
			"SHARDLENS_ACTIVITY_KEY",
			"SHARDLENS_AUDIT_KEY",
			"SHARDLENS_SETTINGS_KEY",
		] as const) {
			expect(secrets).toContain(env[key]);
		}
		expect(secrets).toContain(password);
		expect(secrets).not.toContain("127.0.0.1");
	});
});
