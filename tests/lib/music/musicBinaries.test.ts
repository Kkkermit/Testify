import { delimiter, isAbsolute, join } from "node:path";
import {
	ageInDays,
	candidatesFor,
	findBinaries,
	findBinariesQuietly,
	locate,
	locateYtDlp,
	pickNewest,
	runs,
	statusLines,
} from "@lib/music/musicBinaries.util";

/** The file name the lookup tries first on this system, so the expectations hold on Windows too. */
const exe = (name: string): string => (process.platform === "win32" ? `${name}.exe` : name);

describe("candidatesFor", () => {
	/** Anti-pattern 13: an empty PATH entry or a relative bin would look wherever a start script left the cwd. */
	it("never looks relative to the working directory", () => {
		const candidates = candidatesFor("yt-dlp", undefined, ["/usr/bin", "", ""].join(delimiter), "/repo");

		expect(candidates.filter((candidate) => !isAbsolute(candidate))).toEqual([]);
		expect(candidates).toContain(join("/repo", "bin", exe("yt-dlp")));
	});

	it("finds each binary where its optional npm package puts it", () => {
		const packaged = [
			["yt-dlp", join("/repo", "node_modules", "youtube-dl-exec", "bin", exe("yt-dlp"))],
			["ffmpeg", join("/repo", "node_modules", "ffmpeg-static", exe("ffmpeg"))],
		] as const;

		expect(packaged.filter(([name, path]) => !candidatesFor(name, undefined, "", "/repo").includes(path))).toEqual([]);
	});

	/** A copy on PATH beats the bundled one when both are the same release. */
	it("prefers one on PATH over the bundled copy", () => {
		const candidates = candidatesFor("yt-dlp", undefined, "/usr/bin", "/repo");

		expect(candidates.indexOf(join("/usr/bin", exe("yt-dlp")))).toBeLessThan(
			candidates.indexOf(join("/repo", "node_modules", "youtube-dl-exec", "bin", exe("yt-dlp"))),
		);
	});
});

describe("locate", () => {
	/** A candidate that exists but will not run counts as missing. */
	it("reports nothing when no candidate runs", () => {
		expect(locate("yt-dlp", "/opt/broken", () => false)).toBeNull();
	});
});

describe("findBinaries", () => {
	/** FFmpeg being absent is a supported state, not a failure — most tracks still play without it. */
	it("does not treat a missing FFmpeg as fatal", () => {
		const nothing = { runs: () => false, version: () => null };

		expect(() => findBinaries({}, nothing)).not.toThrow();
		expect(findBinaries({}, nothing)).toEqual({ ytDlp: null, ffmpeg: null, ytDlpVersion: null });
	});

	/** The first search after a start waited for yt-dlp to print its version, and so did every other server. */
	it("finds the same programs without stopping the bot while they answer", async () => {
		const env = { MUSIC_YTDLP_PATH: process.execPath };
		let turns = 0;
		const ticking = setInterval(() => (turns += 1), 1);

		const found = await findBinariesQuietly(env);
		clearInterval(ticking);

		expect(turns).toBeGreaterThan(0);
		expect(found).toMatchObject({ ytDlp: process.execPath, ytDlpVersion: process.version });
		expect(found).toEqual(findBinaries(env));
	});

	/** `MUSIC_YTDLP_PATH=yt-dlp-nightly` names no file from here; only running it finds it on PATH. */
	it("runs a configured name that only PATH can find", async () => {
		const env = { MUSIC_YTDLP_PATH: "node" };

		const found = await findBinariesQuietly(env);

		expect(found.ytDlp).toBe("node");
		expect(found).toEqual(findBinaries(env));
	});
});

describe("locateYtDlp", () => {
	/** The newest copy runs wherever it lives, so `npm run music:setup` takes effect. */
	it("runs the newest copy wherever it lives", () => {
		const versions: Record<string, string> = {
			[join("/repo", "node_modules", "youtube-dl-exec", "bin", "yt-dlp")]: "2026.05.01",
			[join("/repo", "bin", "yt-dlp")]: "2026.09.15",
		};
		const found = locateYtDlp(undefined, (path) => versions[path] ?? null, "", "/repo");

		expect(found).toEqual({ path: join("/repo", "bin", "yt-dlp"), version: "2026.09.15" });
	});

	/** An explicit setting is an explicit choice, however old the file it names. */
	it("runs a configured path even when a newer one exists", () => {
		const found = locateYtDlp("/opt/old", (path) => (path === "/opt/old" ? "2025.01.01" : "2026.09.15"));

		expect(found).toEqual({ path: "/opt/old", version: "2025.01.01" });
	});
});

describe("pickNewest", () => {
	/** Compared as text, "2026.9.3" sorts after "2026.10.1"; padded, it does not. */
	it("does not let an unpadded month sort as a later release", () => {
		expect(
			pickNewest([
				{ path: "october", version: "2026.10.01" },
				{ path: "september", version: "2026.9.3" },
			])?.path,
		).toBe("october");
	});
});

describe("ageInDays", () => {
	it("says nothing about a version that is not a date, and never gives a future release a negative age", () => {
		expect(ageInDays("nightly")).toBeNull();
		expect(ageInDays("2026.12.31", Date.UTC(2026, 8, 22))).toBe(0);
	});
});

describe("the version probe", () => {
	it("asks each binary for its version the way that binary expects", () => {
		const asked: Record<string, string[]> = {};
		const probe = (path: string, args: string[]): boolean => {
			asked[path] = args;
			return false;
		};

		locate("ffmpeg", "/x/ffmpeg", probe);
		locate("yt-dlp", "/x/yt-dlp", probe);

		expect(asked["/x/ffmpeg"]).toEqual(["-version"]);
		expect(asked["/x/yt-dlp"]).toEqual(["--version"]);
	});

	/** Node itself is the picky binary: it exits 0 for `--version` and 9 for `-version`, on every system. */
	it("passes the flag through to the process rather than dropping it", () => {
		const node = process.execPath;

		expect(runs(node, ["--version"])).toBe(true);
		expect(runs(node, ["-version"])).toBe(false);
		expect(locate("yt-dlp", node)).toBe(node);
		// A configured path that fails the probe falls through to PATH; this one was rejected.
		expect(locate("ffmpeg", node)).not.toBe(node);
	});
});

describe("statusLines", () => {
	const NOW = Date.UTC(2026, 8, 22);
	const FOUND = { ytDlp: "/bin/yt-dlp", ffmpeg: "/bin/ffmpeg", ytDlpVersion: "2026.05.01" };

	/** A 403 from YouTube looks like a bug in the bot; this is the line that says it is the extractor's age. */
	it("warns about an old extractor and says how to replace it", () => {
		const text = statusLines(FOUND, false, NOW).join("\n");

		expect(text).toContain("403");
		expect(text).toContain("npm run music:setup");
	});

	it("shows only the bot's owners where the programs are", () => {
		expect(statusLines(FOUND, false, NOW).join("\n")).not.toContain("/bin/");
		expect(statusLines(FOUND, true, NOW).join("\n")).toContain("/bin/ffmpeg");
	});

	it("says what a missing FFmpeg costs", () => {
		expect(statusLines({ ytDlp: null, ffmpeg: null }, false, NOW).join("\n")).toContain("volume cannot be changed");
	});
});
