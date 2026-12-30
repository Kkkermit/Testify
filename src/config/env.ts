import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import { settingProblem } from "@config/settingProblem";
import { BOT_FEATURE_KEYS, isBotFeature } from "@testify/shared";

const id = z.string().regex(/^\d{17,20}$/, "should be a Discord ID (17-20 digits)");

/** `true`/`false` as written in a .env file. `z.coerce.boolean()` reads "false" as true. */
const flag = z.enum(["true", "false"]).transform((value) => value === "true");

/**
 * Written into every page's canonical link, the sitemap, Discord's buttons and the OAuth redirect, so it is a web
 * address with nothing in it a reader should not see: no login, query or fragment, and no character it would escape.
 */
const siteAddress = z
	.url({ abort: true })
	.regex(/^[^\s"'<>\\`]+$/, "should be a plain web address")
	.refine((value) => {
		const url = new URL(value);
		const web = url.protocol === "https:" || url.protocol === "http:";
		return web && url.username === "" && url.password === "" && url.search === "" && url.hash === "";
	}, "should be an http:// or https:// address with no user name, password, query or #");

/** Atlas leaves this in the string it gives, for the reader to replace. */
const LEFT_BLANK = /<(?:db_)?(?:username|password)>/i;

export const envFields = z.object({
	// Required.
	DISCORD_TOKEN: z
		.string()
		.trim()
		.regex(/^[^\s"'“”‘’]+$/, "should be the token alone, with no spaces or quotes"),
	DISCORD_CLIENT_ID: id,
	DISCORD_OWNER_IDS: z
		.string()
		.transform((value) =>
			value
				.split(",")
				.map((part) => part.trim())
				.filter(Boolean),
		)
		.pipe(z.array(id).min(1, "needs at least one Discord user ID")),
	MONGODB_URI: z
		.string()
		.trim()
		.regex(/^mongodb(?:\+srv)?:\/\//, "should start with mongodb:// or mongodb+srv://")
		.refine((value) => !LEFT_BLANK.test(value), "still has <password> in it, where your database's own login goes"),

	// Optional.
	NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
	LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
	DISCORD_DEV_GUILD_ID: id.optional(),
	CHANNEL_ERROR_LOG: id.optional(),
	CHANNEL_GUILD_LOG: id.optional(),
	CHANNEL_DM_LOG: id.optional(),
	CHANNEL_SLASH_COMMAND_LOG: id.optional(),
	CHANNEL_PREFIX_COMMAND_LOG: id.optional(),
	CHANNEL_BUG_REPORT_LOG: id.optional(),
	CHANNEL_SUGGESTION_LOG: id.optional(),
	CHANNEL_EVAL_LOG: id.optional(),

	// Features this bot runs without, such as `music,casino`. Blank runs every one.
	DISABLED_FEATURES: z
		.string()
		.transform((value) =>
			value
				.split(",")
				.map((part) => part.trim().toLowerCase())
				.filter(Boolean),
		)
		.superRefine((names, ctx) => {
			const unknown = names.filter((name) => !isBotFeature(name));
			if (unknown.length > 0) {
				ctx.addIssue({
					code: "custom",
					message: `names ${unknown.join(", ")}, which this bot does not have. The features are: ${BOT_FEATURE_KEYS.join(", ")}`,
				});
			}
		})
		.transform((names) => names.filter(isBotFeature))
		.default([]),

	// The website: a landing page, the docs and the source browser. On by default, and needs no other setting.
	SITE_ENABLED: flag.default(true),
	SITE_GITHUB_TOKEN: z.string().min(1).optional(),
	// Public by design: it is served at /<key>.txt, so a search engine knows the site's pages were sent by its owner.
	INDEXNOW_KEY: z
		.string()
		.regex(/^[a-zA-Z0-9-]{8,128}$/, "should be 8 to 128 letters, digits or dashes")
		.optional(),

	// Dashboard. Off by default, so a bot-only install needs none of these. The website shares its port and address.
	DASHBOARD_ENABLED: flag.default(false),
	DISCORD_CLIENT_SECRET: z.string().min(1).optional(),
	DASHBOARD_BASE_URL: siteAddress.optional(),
	DASHBOARD_SESSION_SECRET: z.string().min(32, "needs at least 32 characters").optional(),
	DASHBOARD_PORT: z.coerce.number().int().min(1).max(65_535).default(3_000),
	DASHBOARD_BIND: z.string().min(1).default("127.0.0.1"),
	DASHBOARD_TRUST_PROXY: flag.default(false),
	// Set by Railway itself in everything it runs, never by hand.
	RAILWAY_PROJECT_ID: z.string().optional(),
	DASHBOARD_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),

	// Music. Both are paths to binaries the bot spawns; blank means "look on PATH".
	MUSIC_YTDLP_PATH: z.string().min(1).optional(),
	MUSIC_FFMPEG_PATH: z.string().min(1).optional(),

	// Support assistant. Without a key it answers by search alone and never contacts anybody.
	SUPPORT_AI_API_KEY: z.string().min(1).optional(),
	SUPPORT_AI_MODEL: z.string().min(1).default("claude-opus-5"),

	// Shardlens: analytics for the bot's owner, in a collector inside the bot on its MongoDB or one they run elsewhere.
	// Off while all are blank, and never a reason not to start: the SDK and the bot check them and warn.
	SHARDLENS_URL: z.string().optional(),
	SHARDLENS_INGEST_KEY: z.string().optional(),
	// Read-only, for the owner console's analytics. Held by the bot and never sent to a browser.
	SHARDLENS_READ_KEY: z.string().optional(),
	// Reads who ran what, from a collector in audit mode, for the owner console alone.
	SHARDLENS_ACTIVITY_KEY: z.string().optional(),
	// `true` runs the collector inside the bot on MONGODB_URI, in place of the four above. Read by the bot, which warns
	// on anything else.
	SHARDLENS_MONGODB: z.string().optional(),
	SHARDLENS_PORT: z.string().optional(),
	// 32 random bytes in base64, for who ran what from the collector inside the bot.
	SHARDLENS_AUDIT_KEY: z.string().optional(),
	// Days the collector inside the bot keeps single events, 7 to 90; blank leaves it to Shardlens's own Settings.
	SHARDLENS_RAW_RETENTION_DAYS: z.string().optional(),
	// 32 random bytes in base64 that encrypt the collector's alert and report webhooks; blank keeps the one it stored.
	SHARDLENS_SETTINGS_KEY: z.string().optional(),
	// Where `testify.config.json` is, when it is not beside `.env`. Only docker-compose.yml sets it.
	TESTIFY_CONFIG: z.string().min(1).optional(),
	// The same settings as the file, as its JSON text, for a host with nowhere to put a file. Read instead of any file.
	TESTIFY_CONFIG_JSON: z.string().min(1).optional(),
});

/** Every variable name, so the support assistant can refuse to repeat one. */
export const ENV_KEYS: readonly string[] = Object.keys(envFields.shape);

const schema = envFields.superRefine((env, ctx) => {
	if (!env.DASHBOARD_ENABLED) return;

	for (const key of ["DISCORD_CLIENT_SECRET", "DASHBOARD_BASE_URL", "DASHBOARD_SESSION_SECRET"] as const) {
		if (env[key] === undefined) {
			ctx.addIssue({ code: "custom", path: [key], message: "is required when DASHBOARD_ENABLED is true" });
		}
	}
});

export type Env = z.infer<typeof schema>;

/** Shorter than this and a value would be found inside ordinary text, so it is not treated as a secret. */
const MIN_SECRET_LENGTH = 8;

function decoded(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/** By pattern, since `URL` refuses a connection string that lists several hosts. */
function credentialsIn(uri: string): string[] {
	const login = /^[a-z+]+:\/\/([^:@/]+)(?::([^@/]+))?@/i.exec(uri)?.slice(1) ?? [];
	return login.filter(Boolean).map(decoded);
}

/** Every configured value that must never be shown, the database's login on its own included. */
export function secretValues(env: Env): string[] {
	const values = [
		env.DISCORD_TOKEN,
		env.DISCORD_CLIENT_SECRET,
		env.DASHBOARD_SESSION_SECRET,
		env.MONGODB_URI,
		env.SUPPORT_AI_API_KEY,
		env.SITE_GITHUB_TOKEN,
		env.SHARDLENS_INGEST_KEY,
		env.SHARDLENS_READ_KEY,
		env.SHARDLENS_ACTIVITY_KEY,
		env.SHARDLENS_AUDIT_KEY,
		env.SHARDLENS_SETTINGS_KEY,
		...credentialsIn(env.MONGODB_URI),
	];

	return values.filter((value): value is string => value !== undefined && value.length >= MIN_SECRET_LENGTH);
}

/** `KEY=` is an empty string, so a blank value has to mean not set. */
function withoutBlanks(source: NodeJS.ProcessEnv): Record<string, string> {
	return Object.fromEntries(
		Object.entries(source).filter((entry): entry is [string, string] => (entry[1] ?? "").trim() !== ""),
	);
}

export interface EnvFile {
	name: ".env" | ".env.development";
	path: string;
	exists: boolean;
}

/** Unnamed, `npm run dev` setting NODE_ENV=development is the only thing that picks `.env.development`. */
export function envFile(
	name: EnvFile["name"] = process.env.NODE_ENV === "development" ? ".env.development" : ".env",
): EnvFile {
	const path = resolve(process.cwd(), name);

	return { name, path, exists: existsSync(path) };
}

interface EnvProblem {
	key: string;
	/** True when the variable was blank or absent, rather than set to something it cannot be. */
	missing: boolean;
	message: string;
}

export class EnvError extends Error {
	readonly file: EnvFile;
	readonly problems: EnvProblem[];

	constructor(file: EnvFile, problems: EnvProblem[]) {
		const lines = problems.map((problem) => `  ${problem.key} ${problem.message}`).join("\n");
		super(`Your ${file.name} file needs attention:\n\n${lines}\n\nRun \`npm run setup\` to build one.`);
		this.name = "EnvError";
		this.file = file;
		this.problems = problems;
	}
}

let cached: Env | undefined;

export function loadEnv(): Env {
	if (cached) return cached;

	const file = envFile();
	if (process.env.JEST_WORKER_ID === undefined && file.exists) loadDotenv({ path: file.path, quiet: true });

	const source = withoutBlanks(process.env);
	const result = schema.safeParse(source, { error: settingProblem });

	if (!result.success) {
		const problems = result.error.issues.map((issue): EnvProblem => {
			const key = String(issue.path[0]);
			const missing = !(key in source);
			return { key, missing, message: missing && issue.code !== "custom" ? "is not set" : issue.message };
		});
		// Each wrong ID in a list is an issue of its own, all saying the same.
		const once = new Map(problems.map((problem) => [`${problem.key} ${problem.message}`, problem]));
		throw new EnvError(file, [...once.values()]);
	}

	// The Shardlens collector reads this itself when it is not handed it, so a key the bot warned about and left out
	// would stop it starting.
	delete process.env.SHARDLENS_SETTINGS_KEY;
	cached = Object.freeze(result.data);
	return cached;
}

/** Used by the tests so each one can load a different environment. */
export function resetEnv(): void {
	cached = undefined;
}
