import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, type Readable } from "node:stream";
import { ServiceError, toError, UserFacingError } from "@core/errors";
import { truncate } from "@lib/format/format.util";
import { observe } from "@lib/infra/serviceHealth.util";
import { MUSIC_SOURCE_NAMES, SEARCH_RESULTS, UNITY_VOLUME } from "@lib/music/music.constants";
import {
	type DownloadProblem,
	type OpenStream,
	type MusicBinaries,
	type MusicSource,
	type RemoteFormat,
	type StreamPlan,
	type Query,
	type Track,
} from "@lib/music/music.types";
import { clampVolume } from "@lib/music/musicFormat.util";
import { aboutTheTrack, classifyProblem, neverAnswered } from "@lib/music/musicProblem.util";
import { sourceOfHost } from "@lib/music/musicQuery.util";

/** Everything that shells out to yt-dlp, with the parsing kept pure beside it. */

const RESOLVE_TIMEOUT_MS = 30_000;

export const PLAYLIST_LIMIT = 100;

/** The subset of yt-dlp's JSON this needs; it emits far more, and the rest is dropped as soon as it is read. */
export interface TrackInfo {
	title?: string | null;
	uploader?: string | null;
	channel?: string | null;
	duration?: number | null;
	thumbnail?: string | null;
	webpage_url?: string | null;
	url?: string | null;
	original_url?: string | null;
	is_live?: boolean | null;
	formats?: RemoteFormat[] | null;
	entries?: TrackInfo[] | null;
}

const KEPT = [
	"title",
	"uploader",
	"channel",
	"duration",
	"thumbnail",
	"webpage_url",
	"url",
	"original_url",
	"is_live",
] as const satisfies readonly (keyof TrackInfo)[];

const KEPT_OF_FORMAT = [
	"format_id",
	"acodec",
	"vcodec",
	"ext",
	"protocol",
	"abr",
	"tbr",
	"language_preference",
] as const satisfies readonly (keyof RemoteFormat)[];

function only<Kept extends object>(from: Kept, keys: readonly (keyof Kept)[]): Kept {
	return Object.fromEntries(keys.filter((key) => key in from).map((key) => [key, from[key]])) as Kept;
}

/** A record is about a megabyte, nearly all of it subtitle addresses in every language, and a hundred are remembered. */
function trimmed(info: TrackInfo): TrackInfo {
	return {
		...only(info, KEPT),
		...(Array.isArray(info.formats) ? { formats: info.formats.map((format) => only(format, KEPT_OF_FORMAT)) } : {}),
		...(Array.isArray(info.entries) ? { entries: info.entries.map(trimmed) } : {}),
	};
}

function addressOf(info: TrackInfo): string | null {
	return info.webpage_url ?? info.original_url ?? info.url ?? null;
}

const NAME_MAX = 200;

function nameFrom(value: unknown): string | null {
	if (typeof value !== "string") return null;

	const name = truncate(
		value
			.slice(0, NAME_MAX * 4)
			.replaceAll(/[\s\p{Cc}]+/gu, " ")
			.trim(),
		NAME_MAX,
	);
	return name === "" ? null : name;
}

/** A SoundCloud set is listed by address alone, whose last part is the track's name. */
function nameFromAddress(url: string): string | null {
	const slug = /^https?:\/\/(?:www\.|m\.)?soundcloud\.com\/[\w-]+\/([\w-]+)/i.exec(url)?.[1];
	return nameFrom(slug?.replaceAll(/[-_]+/g, " "));
}

/** Discord refuses a whole message over one picture address it cannot read. */
function pictureFrom(value: unknown): string | null {
	return typeof value === "string" && /^https?:/i.test(value) && URL.canParse(value) ? value : null;
}

/**
 * One yt-dlp entry as a track, or null; a live stream has no duration, which stops an ended broadcast looking broken.
 */
export function trackFromInfo(info: TrackInfo, requestedBy: string, source: Track["source"]): Track | null {
	const url = addressOf(info);
	if (url === null || url === "") return null;

	const durationSeconds = info.is_live === true ? null : (info.duration ?? null);

	return {
		url,
		title: nameFrom(info.title) ?? nameFromAddress(url) ?? "Unknown track",
		author: nameFrom(info.uploader) ?? nameFrom(info.channel),
		durationMs: durationSeconds === null || durationSeconds <= 0 ? null : Math.round(durationSeconds * 1_000),
		thumbnail: pictureFrom(info.thumbnail),
		source,
		requestedBy,
	};
}

export function withDetails(track: Track, info: TrackInfo): Track {
	const full = trackFromInfo({ ...info, url: track.url }, track.requestedBy, track.source);

	return {
		...track,
		title: nameFrom(info.title) ?? track.title,
		author: full?.author ?? track.author,
		durationMs: full?.durationMs ?? track.durationMs,
		thumbnail: full?.thumbnail ?? track.thumbnail,
	};
}

/** Flattens the single-track and playlist shapes into one list, capped so a huge playlist cannot flood a guild. */
export function tracksFromInfo(
	info: TrackInfo,
	requestedBy: string,
	source: Track["source"],
	limit = PLAYLIST_LIMIT,
): Track[] {
	const entries = info.entries ?? null;
	const list = entries === null ? [info] : entries.slice(0, limit);

	return list
		.map((entry) => trackFromInfo(entry, requestedBy, source))
		.filter((track): track is Track => track !== null);
}

/** A download refused for a reason the player knows, which the reader is told rather than handed a stack. */
export class MusicProblemError extends UserFacingError {
	constructor(
		readonly problem: DownloadProblem,
		hint?: string,
	) {
		super(hint === undefined ? problem.advice : `${problem.advice} ${hint}`);
	}
}

/** yt-dlp's generic extractor fetches whatever address it is handed, so only the site extractors run. */
const SITE_EXTRACTORS = ["--use-extractors", "default,-generic"];

/** What yt-dlp is asked for, given what the person typed. */
export function argumentsFor(query: Query, results = SEARCH_RESULTS): string[] {
	if (query.kind === "url") return [query.url];

	const prefix = query.source === "soundcloud" ? "scsearch" : "ytsearch";

	return [`${prefix}${String(results)}:${query.terms}`];
}

async function runYtDlp(binary: string, args: string[], timeoutMs = RESOLVE_TIMEOUT_MS): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
		const timer = setTimeout(() => {
			child.kill();
			reject(new Error(`yt-dlp timed out after ${String(timeoutMs)}ms`));
		}, timeoutMs);

		let out = "";
		let err = "";
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (chunk: string) => (out += chunk));
		child.stderr.setEncoding("utf8");
		child.stderr.on("data", (chunk: string) => (err += chunk));

		child.once("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.once("close", (code) => {
			clearTimeout(timer);
			if (code === 0) resolve(out);
			else reject(new Error(err.trim() === "" ? `yt-dlp exited ${String(code)}` : err.trim()));
		});
	});
}

/** A video that is private, removed or DRM-protected is an answer from the source, not a sign that it is down. */
function blamesSource(error: unknown): boolean {
	return !aboutTheTrack(classifyProblem(toError(error).message));
}

function askSource(source: MusicSource, binary: string, args: string[]): Promise<string> {
	// Only the two services the status page tracks are recorded; any other site is just a site.
	if (source !== "youtube" && source !== "soundcloud") return runYtDlp(binary, args);

	return observe(MUSIC_SOURCE_NAMES[source], () => runYtDlp(binary, args), { blame: blamesSource });
}

function sourceOfUrl(url: string): MusicSource {
	try {
		return sourceOfHost(new URL(url).hostname);
	} catch {
		return "other";
	}
}

/** yt-dlp prints one JSON document per result, so a search comes back as several lines rather than an array. */
export function parseJsonLines(stdout: string): TrackInfo[] {
	return stdout
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.startsWith("{"))
		.flatMap((line) => {
			try {
				return [trimmed(JSON.parse(line) as TrackInfo)];
			} catch {
				return [];
			}
		});
}

/** How many SoundCloud results a search reads to find one that plays, since a DRM-protected one first must not end it. */
export const SOUNDCLOUD_SEARCH_DEPTH = 5;

const NOTHING_PLAYABLE: DownloadProblem = {
	kind: "drm",
	advice: "Everything SoundCloud found for that is DRM-protected, so no bot can play it. Try a different search.",
};

/** A result with no formats is one the service would not hand over: DRM-protected, or blocked where the bot runs. */
function isPlayable(info: TrackInfo): boolean {
	return Array.isArray(info.formats) && info.formats.length > 0;
}

/** Only a full SoundCloud search skips what cannot play; a flat search reads no formats to judge by. */
function skipsLocked(query: Query, flat: boolean): boolean {
	return query.kind === "search" && query.source === "soundcloud" && !flat;
}

export async function resolveTracks(
	query: Query,
	requestedBy: string,
	binaries: MusicBinaries,
	options: { flat?: boolean; results?: number } = {},
): Promise<Track[]> {
	if (binaries.ytDlp === null) {
		throw new UserFacingError("Music needs `yt-dlp`, which is not installed. Run `npm run music:setup` on the host.");
	}

	const flat = options.flat === true;
	const skipping = skipsLocked(query, flat);
	// With this flag yt-dlp returns a protected result without formats rather than failing the whole search.
	const results = skipping ? Math.max(options.results ?? SEARCH_RESULTS, SOUNDCLOUD_SEARCH_DEPTH) : options.results;

	// A link to a channel or an artist is a list too, and read in full it is one request for everything they ever posted.
	const listed = flat || query.kind === "url";

	const args = [
		"--dump-json",
		"--no-warnings",
		"--no-progress",
		"--ignore-config",
		...SITE_EXTRACTORS,
		...(listed ? ["--flat-playlist", "--playlist-end", String(PLAYLIST_LIMIT)] : []),
		...(flat ? [] : ["--no-playlist"]),
		...(skipping ? ["--ignore-no-formats-error"] : []),
		...argumentsFor(query, results),
	];

	let stdout: string;
	try {
		stdout = await askSource(query.source, binaries.ytDlp, args);
	} catch (error) {
		const { message } = toError(error);
		const problem = classifyProblem(message);
		if (problem !== null) throw new MusicProblemError(problem);
		if (neverAnswered(message)) throw new ServiceError(MUSIC_SOURCE_NAMES[query.source], error);
		throw error;
	}
	const documents = parseJsonLines(stdout);
	const usable = skipping ? documents.filter(isPlayable) : documents;
	if (usable.length === 0 && documents.length > 0) throw new MusicProblemError(NOTHING_PLAYABLE);

	// A full record is the one the player asks for next, so keeping it saves asking the service twice for every song.
	for (const info of usable) {
		const url = addressOf(info);
		if (url !== null && isPlayable(info)) remember(url, info, binaries.ytDlp);
	}

	return usable.flatMap((info) => tracksFromInfo(info, requestedBy, query.source));
}

/** Format ids are stable for a video, so ten minutes of reuse is safe and saves an extraction per re-open. */
const DESCRIBED_TTL_MS = 600_000;
const DESCRIBED_MAX = 100;

/** Descriptions already fetched, keyed by binary and address, so a re-open does not ask YouTube twice. */
const described = new Map<string, { info: TrackInfo; at: number }>();

function describedKey(url: string, binary: string): string {
	return `${binary}\n${url}`;
}

/** Drops a cached description, so a track the downloader refused is looked at afresh on its next go. */
export function forgetDescription(url: string, binaries: MusicBinaries): void {
	if (binaries.ytDlp !== null) described.delete(describedKey(url, binaries.ytDlp));
}

function remember(url: string, info: TrackInfo, binary: string, at = Date.now()): void {
	const key = describedKey(url, binary);
	described.delete(key);
	described.set(key, { info, at });

	if (described.size > DESCRIBED_MAX) {
		const oldest = described.keys().next();
		if (oldest.done !== true) described.delete(oldest.value);
	}
}

/** The full record for one track, which is what carries the format list the plan is chosen from. */
export async function describeTrack(url: string, binaries: MusicBinaries, now = Date.now()): Promise<TrackInfo | null> {
	if (binaries.ytDlp === null) return null;

	const cached = described.get(describedKey(url, binaries.ytDlp));
	if (cached !== undefined && now - cached.at < DESCRIBED_TTL_MS) return cached.info;

	const stdout = await askSource(sourceOfUrl(url), binaries.ytDlp, [
		"--dump-single-json",
		"--no-warnings",
		"--no-progress",
		"--ignore-config",
		...SITE_EXTRACTORS,
		"--no-playlist",
		"--playlist-items",
		"1",
		url,
	]);

	const info = parseJsonLines(stdout).at(0) ?? null;
	if (info !== null) remember(url, info, binaries.ytDlp, now);

	return info;
}

interface StreamOptions {
	/** A percentage of the track's own level; only the transcoding path can change it. */
	volume?: number;
	/** Where in the track to start, which is how a setting changed mid-track picks up where it was. */
	seekMs?: number;
	/** Told what a dying downloader said, which is the only place the reason is written down. */
	onProblem?: (message: string) => void;
}

/**
 * How far ahead of the player the download may get; without room, yt-dlp blocks on a full pipe and its connection is
 * dropped.
 */
const BUFFER_BYTES = 1 << 24;

/** The last of stderr, which is all that is worth keeping and all that can be logged safely. */
const PROBLEM_TAIL = 500;

/** `--no-playlist`, or a link copied out of a playlist streams the whole list down one pipe. */
export function ytDlpStreamArgs(formatId: string, url: string): string[] {
	return [
		"--quiet",
		"--no-warnings",
		"--no-progress",
		"--ignore-config",
		...SITE_EXTRACTORS,
		"--no-playlist",
		"--retries",
		"10",
		"--fragment-retries",
		"10",
		"--socket-timeout",
		"30",
		"-f",
		formatId,
		"-o",
		"-",
		url,
	];
}

const SCRATCH_PREFIX = "testify-music-";

/** yt-dlp writes a fragmented stream's `--Frag<n>.part` pieces where it runs, whatever `--paths` says. */
function scratchFolder(): string | undefined {
	try {
		// The process id is how a later start tells a stranded folder from one another running bot is using.
		return mkdtempSync(join(tmpdir(), `${SCRATCH_PREFIX}${String(process.pid)}-`));
	} catch {
		// Without one, a stream that arrives whole still plays from the bot's own folder.
		return undefined;
	}
}

/** Signal 0 only asks whether a process exists; EPERM means it does, under another user. */
function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

/** Removes the download folders a bot that crashed or was killed mid-track left behind, and returns how many. */
export async function sweepScratchFolders(
	root = tmpdir(),
	startedAt = Date.now() - process.uptime() * 1_000,
): Promise<number> {
	const stranded = async (name: string): Promise<boolean> => {
		const pid = Number(new RegExp(`^${SCRATCH_PREFIX}(\\d+)-`).exec(name)?.[1]);
		if (!Number.isInteger(pid)) return false;
		const path = join(root, name);

		// A container starts the bot as the same process every time, so a folder with this id is stale only if older.
		if (pid === process.pid ? (await stat(path)).mtimeMs >= startedAt : isRunning(pid)) return false;

		await rm(path, { recursive: true, force: true });
		return true;
	};

	// One that cannot be read or removed belongs to another user or has just gone, and is not this run's to fix.
	const outcomes = await Promise.allSettled((await readdir(root)).map(stranded));
	return outcomes.filter((outcome) => outcome.status === "fulfilled" && outcome.value).length;
}

/**
 * Reads `source` into a buffer the player drains at its own pace; `pipe` does not carry errors, so they are forwarded
 * by hand.
 */
function buffer(source: Readable): PassThrough {
	const sink = new PassThrough({ readableHighWaterMark: BUFFER_BYTES });

	source.on("error", (error: Error) => sink.destroy(error));
	source.pipe(sink);

	return sink;
}

/** YouTube's best Opus is about this, so a re-encode loses as little as it can without inflating the stream. */
export const TRANSCODE_BITRATE = "160k";

/** `-ss` before `-i` discards packets rather than decoding them, and the output is 48 kHz Opus. */
export function ffmpegArgs(options: StreamOptions = {}): string[] {
	const seekMs = Math.max(0, Math.round(options.seekMs ?? 0));
	const volume = clampVolume(options.volume ?? UNITY_VOLUME);

	return [
		"-hide_banner",
		"-loglevel",
		"error",
		...(seekMs > 0 ? ["-ss", (seekMs / 1_000).toFixed(3)] : []),
		"-i",
		"pipe:0",
		"-vn",
		...(volume === UNITY_VOLUME ? [] : ["-af", `volume=${(volume / 100).toFixed(3)}`]),
		"-c:a",
		"libopus",
		"-b:a",
		TRANSCODE_BITRATE,
		"-ar",
		"48000",
		"-ac",
		"2",
		"-f",
		"opus",
		"pipe:1",
	];
}

/**
 * Opens a playable stream; yt-dlp does every HTTP request, because the static FFmpeg build segfaults on any hostname.
 */
export function openStream(
	url: string,
	plan: StreamPlan,
	binaries: MusicBinaries,
	options: StreamOptions = {},
): OpenStream {
	if (binaries.ytDlp === null) throw new UserFacingError("Music needs `yt-dlp`, which is not installed.");
	const ffmpeg = plan.shape === "transcode" ? binaries.ffmpeg : undefined;
	if (ffmpeg === null) throw new UserFacingError("That track needs FFmpeg to play, and it is not installed.");

	const scratch = scratchFolder();
	const source = spawn(binaries.ytDlp, ytDlpStreamArgs(plan.formatId, url), {
		cwd: scratch,
		// yt-dlp's one-file build unpacks itself here, and a killed one never clears that up.
		env: scratch === undefined ? undefined : { ...process.env, TMPDIR: scratch, TEMP: scratch, TMP: scratch },
		stdio: ["ignore", "pipe", "pipe"],
		windowsHide: true,
	});

	let complaint = "";
	source.stderr.setEncoding("utf8");
	source.stderr.on("data", (chunk: string) => (complaint = `${complaint}${chunk}`.slice(-PROBLEM_TAIL)));
	// Unlistened, a downloader that will not start is thrown at the whole process, and its folder is never cleared.
	source.on("error", (error) => (complaint = error.message));
	source.once("close", (code) => {
		// A killed download leaves its pieces behind.
		if (scratch !== undefined) void rm(scratch, { recursive: true, force: true }).catch(() => undefined);
		if (code !== 0 && code !== null)
			options.onProblem?.(complaint.trim() === "" ? `yt-dlp exited ${String(code)}` : complaint.trim());
	});

	if (ffmpeg === undefined) {
		const stream = buffer(source.stdout);

		return {
			stream,
			plan,
			// Kill the whole tree, since a surviving child keeps the pipe open.
			close: () => {
				source.kill("SIGKILL");
				source.stdout.destroy();
				stream.destroy();
			},
		};
	}

	const transcoder = spawn(ffmpeg, ffmpegArgs(options), {
		stdio: ["pipe", "pipe", "ignore"],
		windowsHide: true,
	});

	transcoder.on("error", () => source.kill("SIGKILL"));
	source.stdout.pipe(transcoder.stdin);
	// A dead transcoder must not leave yt-dlp writing into a closed pipe for the rest of the process's life.
	source.stdout.on("error", () => transcoder.kill("SIGKILL"));
	transcoder.stdin.on("error", () => source.kill("SIGKILL"));

	// The buffer goes after FFmpeg: it reads eagerly, so it is what keeps yt-dlp off a full pipe.
	const stream = buffer(transcoder.stdout);

	return {
		stream,
		plan,
		close: () => {
			source.kill("SIGKILL");
			transcoder.kill("SIGKILL");
			source.stdout.destroy();
			transcoder.stdout.destroy();
			stream.destroy();
		},
	};
}
