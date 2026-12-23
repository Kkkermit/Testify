import { type ProblemKind, type DownloadProblem } from "@lib/music/music.types";

/** What a dying downloader said, sorted into the few answers that change what the player should do next. */

const PATTERNS: { kind: ProblemKind; pattern: RegExp; advice: string }[] = [
	{
		// Before the bot check, because YouTube opens both with "Sign in to confirm".
		kind: "unavailable",
		pattern: /confirm your age|inappropriate for some users/i,
		advice: "That video is age-restricted, so it only plays for a signed-in account. Try another upload of it.",
	},
	{
		kind: "bot-check",
		pattern: /sign in to confirm|not a bot/i,
		advice: "YouTube asked this host to prove it is not a bot, so it would not hand over the audio.",
	},
	{
		// YouTube's own wording, passed through by yt-dlp, when it stops trusting the session a request came with.
		kind: "session",
		pattern: /page needs to be reloaded|rate-limited by YouTube|HTTP Error 429/i,
		advice: "YouTube would not hand over the audio just now — it stopped trusting this host's session.",
	},
	{
		kind: "drm",
		pattern: /DRM protected/i,
		advice: "That track is DRM-protected, so no bot can play it. Try another upload of the same song.",
	},
	{
		kind: "unavailable",
		pattern: /premieres in|live event will begin/i,
		advice: "That has not started yet. Try it again once it is on.",
	},
	{
		kind: "unavailable",
		pattern: /unsupported url|no suitable extractor/i,
		advice: "That is not a link I can play. Use one from YouTube or SoundCloud, or search by name.",
	},
	{
		kind: "unavailable",
		pattern:
			/video unavailable|private video|(?:video|recording) is not available|video has been removed|removed by the uploader|not made this video available|not available in your country|members-only|HTTP Error 4(?:04|10)/i,
		advice: "That video is unavailable — private, removed, or blocked where the bot is hosted.",
	},
	{
		kind: "forbidden",
		pattern: /HTTP Error 403|403: Forbidden/i,
		advice:
			"YouTube refused the download. An out-of-date yt-dlp is the usual cause — run `npm run music:setup` on the host.",
	},
	{
		// yt-dlp's wording when a fragmented stream's pieces cannot be written, which no retry can change.
		kind: "disk",
		pattern: /unable to open for writing|permission denied|no space left on device|read-only file system/i,
		advice: "The bot could not save the download on its host — the system's temporary folder is full or not writable.",
	},
];

/** The service answered about this one track, which is neither a fault on its side nor worth trying elsewhere. */
export function aboutTheTrack(problem: DownloadProblem | null): boolean {
	return problem?.kind === "unavailable" || problem?.kind === "drm";
}

/** The service, or the way to it, never answered; nothing about the track or the bot is wrong. */
export function neverAnswered(message: string): boolean {
	return /yt-dlp timed out|name resolution|getaddrinfo failed|connection (?:refused|reset)|network is unreachable|read operation timed out/i.test(
		message,
	);
}

export function classifyProblem(message: string): DownloadProblem | null {
	const match = PATTERNS.find(({ pattern }) => pattern.test(message));

	return match === undefined ? null : { kind: match.kind, advice: match.advice };
}
