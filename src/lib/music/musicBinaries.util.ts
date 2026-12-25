import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { DAY_MS } from "@config/constants";
import { repoRoot } from "@core/paths";
import { type MusicBinaries } from "@lib/music/music.types";

/** Finding the two executables the player spawns, and saying plainly when one is missing. */

type Program = "yt-dlp" | "ffmpeg";

/** YouTube changes often enough that an extractor older than this is the likeliest cause of a 403. */
const STALE_AFTER_DAYS = 30;

/** The flags differ: `ffmpeg --version` exits 8 and `yt-dlp -version` exits 2. */
const VERSION_FLAG: Record<Program, string> = { "yt-dlp": "--version", ffmpeg: "-version" };

const run = promisify(execFile);

/**
 * The first line a copy prints for its version, or null when it would not run. It is run rather than looked for,
 * because a file that exists and will not execute is worse, and never waited on, which would stop every server.
 */
export async function versionOf(name: Program, path: string): Promise<string | null> {
	try {
		const { stdout } = await run(path, [VERSION_FLAG[name]], { encoding: "utf8", timeout: 10_000, windowsHide: true });
		const [first = ""] = stdout.trim().split("\n");
		return first === "" ? null : first.trim();
	} catch {
		return null;
	}
}

/** Where the optional npm packages put their binaries; nothing is found when one could not install. */
function packaged(name: Program, executable: string, root: string): string[] {
	const inModules = (...segments: string[]): string => join(root, "node_modules", ...segments);

	if (name === "yt-dlp") return [inModules("youtube-dl-exec", "bin", executable)];
	return [inModules("ffmpeg-static", executable)];
}

/** Every place a binary might be, in precedence order; for yt-dlp only the tie-break, since the newest runs. */
export function candidatesFor(
	name: Program,
	configured: string | undefined,
	pathVar = process.env.PATH ?? "",
	root = repoRoot(),
): string[] {
	const executables = process.platform === "win32" ? [`${name}.exe`, name] : [name];
	const onPath = pathVar
		.split(delimiter)
		.filter((entry) => entry !== "")
		.flatMap((entry) => executables.map((executable) => join(entry, executable)));

	return [
		...(configured === undefined ? [] : [configured]),
		...onPath,
		...executables.flatMap((executable) => packaged(name, executable, root)),
		// Resolved from the repository rather than the working directory, which a start script can change.
		...executables.map((executable) => join(root, "bin", executable)),
	];
}

/** yt-dlp versions are release dates — `2026.09.15`, sometimes with a fourth part — so they sort as dates do. */
function releaseDateOf(version: string): Date | null {
	const match = /^(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(version.trim());
	if (match === null) return null;

	const [, year = "", month = "", day = ""] = match;
	const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));

	return Number.isNaN(date.getTime()) ? null : date;
}

function versionKey(version: string): string {
	const parts = version
		.trim()
		.split(".")
		.map((part) => part.padStart(6, "0"));

	return parts.join(".");
}

/** Whole days since the release, or null for a version that is not a date. */
export function ageInDays(version: string, now = Date.now()): number | null {
	const released = releaseDateOf(version);
	if (released === null) return null;

	return Math.max(0, Math.floor((now - released.getTime()) / DAY_MS));
}

interface Found {
	path: string;
	version: string;
}

/** A configured path wins outright; otherwise the newest, and the earlier of two the same, as the lookup order says. */
export function pickYtDlp(found: Found[], configured?: string): Found | null {
	const own = found.find(({ path }) => path === configured);
	if (own !== undefined) return own;

	let best: Found | null = null;

	for (const candidate of found) {
		if (best === null || versionKey(candidate.version) > versionKey(best.version)) best = candidate;
	}

	return best;
}

/** Every copy that runs, in precedence order. */
async function copiesOf(name: Program, configured: string | undefined): Promise<Found[]> {
	// A configured value is run without looking for the file first, because it may be a bare name on PATH.
	const candidates = candidatesFor(name, configured).filter((path) => path === configured || existsSync(path));
	const copies = await Promise.all(candidates.map(async (path) => ({ path, version: await versionOf(name, path) })));

	return copies.filter((copy): copy is Found => copy.version !== null);
}

export async function findBinaries(env: {
	MUSIC_YTDLP_PATH?: string | undefined;
	MUSIC_FFMPEG_PATH?: string | undefined;
}): Promise<MusicBinaries> {
	const [ytDlps, ffmpegs] = await Promise.all([
		copiesOf("yt-dlp", env.MUSIC_YTDLP_PATH),
		copiesOf("ffmpeg", env.MUSIC_FFMPEG_PATH),
	]);
	const ytDlp = pickYtDlp(ytDlps, env.MUSIC_YTDLP_PATH);

	return { ytDlp: ytDlp?.path ?? null, ffmpeg: ffmpegs[0]?.path ?? null, ytDlpVersion: ytDlp?.version ?? null };
}

/** Where the programs are is for the bot's owners, since a path can carry the name of whoever runs it. */
export function statusLines(found: MusicBinaries, forOwner: boolean, now = Date.now()): string[] {
	const lines: string[] = [];
	const where = (path: string): string => (forOwner ? ` — \`${path}\`` : "");
	const version = found.ytDlpVersion ?? null;
	const age = version === null ? null : ageInDays(version, now);

	if (found.ytDlp === null) {
		lines.push("✗ **yt-dlp** — not found. Run `npm run music:setup` on the host.");
	} else {
		const aged = version === null ? "" : ` ${version}${age === null ? "" : ` (${String(age)} days old)`}`;
		lines.push(`✓ **yt-dlp**${aged}${where(found.ytDlp)}`);
	}

	lines.push(found.ffmpeg === null ? "✗ **FFmpeg** — not found" : `✓ **FFmpeg**${where(found.ffmpeg)}`);

	if (age !== null && age > STALE_AFTER_DAYS) {
		lines.push(
			"-# ⚠️ YouTube changes often, and an extractor this old is the usual cause of `HTTP Error 403`. Run `npm run music:setup` on the host, then restart the bot.",
		);
	}

	if (found.ffmpeg === null) {
		lines.push("-# Without FFmpeg, tracks not already in Opus cannot play and the volume cannot be changed.");
	}

	return lines;
}
