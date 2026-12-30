import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ENV_KEYS } from "@config/env";
import { BOT_FEATURE_KEYS } from "@testify/shared";

const ROOT = resolve(__dirname, "../..");
const read = (file: string): string => readFileSync(resolve(ROOT, file), "utf8");

/** Set by the scripts, the image or the host itself, never by somebody filling in a file. */
const NOT_IN_TEMPLATES = ["NODE_ENV", "RAILWAY_PROJECT_ID"];
const NOT_IN_COMPOSE = ["NODE_ENV", "RAILWAY_PROJECT_ID", "MUSIC_YTDLP_PATH", "MUSIC_FFMPEG_PATH"];

describe("the files a new install starts from", () => {
	it.each([".env.example", ".env.development.example"])("%s lists every variable the bot reads", (file) => {
		const listed = new Set([...read(file).matchAll(/^([A-Z_]+)=/gm)].map((match) => match[1]));

		expect(ENV_KEYS.filter((key) => !NOT_IN_TEMPLATES.includes(key) && !listed.has(key))).toEqual([]);
	});

	/** The comment above DISABLED_FEATURES is where a host learns what may go in it, so it names every feature. */
	it.each([".env.example", ".env.development.example"])("%s names every feature that can be switched off", (file) => {
		const comment = /((?:^#.*\n)+)DISABLED_FEATURES=/m.exec(read(file))?.[1] ?? "";
		const words = new Set(comment.split(/[^a-z-]+/));

		expect(BOT_FEATURE_KEYS.filter((key) => !words.has(key))).toEqual([]);
	});

	/** The support key was set in .env and silently ignored by `docker compose up`. */
	it("docker-compose.yml passes every variable through to the bot", () => {
		const compose = read("docker-compose.yml");

		expect(ENV_KEYS.filter((key) => !NOT_IN_COMPOSE.includes(key) && !compose.includes(`${key}:`))).toEqual([]);
	});
});
