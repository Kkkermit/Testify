import { delimiter, isAbsolute, join } from "node:path";
import {
	ageInDays,
	candidatesFor,
	findBinaries,
	pickYtDlp,
	statusLines,
	versionOf,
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

describe("findBinaries", () => {
	/** The first search after a start waited for yt-dlp to print its version, and so did every other server. */
	it("finds a program without stopping the bot while it answers", async () => {
		let turns = 0;
		const ticking = setInterval(() => (turns += 1), 1);

		const found = await findBinaries({ MUSIC_YTDLP_PATH: process.execPath });
		clearInterval(ticking);

		expect(turns).toBeGreaterThan(0);
		expect(found).toMatchObject({ ytDlp: process.execPath, ytDlpVersion: process.version });
	});

	/** `MUSIC_YTDLP_PATH=yt-dlp-nightly` names no file from here; only running it finds it on PATH. */
	it("runs a configured name that only PATH can find", async () => {
		expect((await findBinaries({ MUSIC_YTDLP_PATH: "node" })).ytDlp).toBe("node");
	});
});

describe("pickYtDlp", () => {
	const npm = { path: "/repo/node_modules/youtube-dl-exec/bin/yt-dlp", version: "2026.9.3" };
	const fetched = { path: "/repo/bin/yt-dlp", version: "2026.10.01" };

	/** `npm run music:setup` writes to the last place looked, and compared as text "2026.9.3" is the later release. */
	it("runs the newest copy wherever it lives", () => {
		expect(pickYtDlp([npm, fetched])).toBe(fetched);
	});

	/** An explicit setting is an explicit choice, however old the file it names. */
	it("runs a configured path even when a newer one exists", () => {
		expect(pickYtDlp([npm, fetched], npm.path)).toBe(npm);
	});
});

describe("ageInDays", () => {
	it("says nothing about a version that is not a date, and never gives a future release a negative age", () => {
		expect(ageInDays("nightly")).toBeNull();
		expect(ageInDays("2026.12.31", Date.UTC(2026, 8, 22))).toBe(0);
	});
});

describe("versionOf", () => {
	/** Node is the picky program here: it exits 0 for `--version`, as yt-dlp does, and 9 for `-version`, as FFmpeg takes. */
	it("asks each program the way it expects, and counts one that will not run as missing", async () => {
		expect(await versionOf("yt-dlp", process.execPath)).toBe(process.version);
		expect(await versionOf("ffmpeg", process.execPath)).toBeNull();
		expect(await versionOf("yt-dlp", "/opt/missing")).toBeNull();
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
