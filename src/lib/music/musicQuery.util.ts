import { type MusicSource, type Query } from "@lib/music/music.types";

/** What a `/play` argument turns out to be, before anything touches the network. */

const HOSTS: { pattern: RegExp; source: MusicSource }[] = [
	{ pattern: /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i, source: "youtube" },
	{ pattern: /(^|\.)soundcloud\.com$/i, source: "soundcloud" },
	{ pattern: /(^|\.)spotify\.com$/i, source: "spotify" },
];

/** A search prefix a reader can type to force one service, mirroring yt-dlp's own `ytsearch:`. */
const PREFIXES: { prefix: string; source: MusicSource }[] = [
	{ prefix: "yt:", source: "youtube" },
	{ prefix: "sc:", source: "soundcloud" },
];

/** A name may end in the root's dot, which resolvers ignore, so `localhost.` is still `localhost`. */
function withoutRootDot(hostname: string): string {
	return hostname.endsWith(".") ? hostname.slice(0, -1) : hostname;
}

export function sourceOfHost(hostname: string): MusicSource {
	const host = withoutRootDot(hostname);
	return HOSTS.find((entry) => entry.pattern.test(host))?.source ?? "other";
}

/** Splits a raw argument into an address to fetch or terms to search for. */
export function resolveQuery(raw: string): Query | null {
	const trimmed = raw.trim();
	if (trimmed === "") return null;

	const url = asUrl(trimmed);
	if (url !== null) return { kind: "url", url: url.toString(), source: sourceOfHost(url.hostname) };

	for (const { prefix, source } of PREFIXES) {
		if (trimmed.toLowerCase().startsWith(prefix)) {
			const terms = trimmed.slice(prefix.length).trim();
			return terms === "" ? null : { kind: "search", terms, source, named: true };
		}
	}

	return { kind: "search", terms: trimmed, source: "youtube" };
}

/** Names that only ever lead into the host's own network, which no music service is reached by. */
const LOCAL_NAME = /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)$/i;

/** An address literal or a bare name is the host's own network rather than a site, whatever its numbers. */
function isLocalHost(hostname: string): boolean {
	const host = withoutRootDot(hostname);
	return host.startsWith("[") || /^[\d.]+$/.test(host) || !host.includes(".") || LOCAL_NAME.test(host);
}

/** Only http(s) to a public name: anything else reads as search text rather than as somewhere to fetch. */
function asUrl(value: string): URL | null {
	if (!/^https?:\/\//i.test(value)) return null;

	try {
		const url = new URL(value);
		return isLocalHost(url.hostname) ? null : url;
	} catch {
		return null;
	}
}

/** The address of one video, whichever playlist it was shared from. */
function namesVideo(url: URL): boolean {
	const short = /(^|\.)youtu\.be$/i.test(withoutRootDot(url.hostname)) && url.pathname !== "/";

	return short || url.searchParams.has("v") || /^\/(?:shorts|live|embed)\/./.test(url.pathname);
}

export function isPlaylistUrl(url: string): boolean {
	const parsed = asUrl(url);
	if (parsed === null) return false;

	const source = sourceOfHost(parsed.hostname);

	if (source === "youtube") {
		return parsed.pathname === "/playlist" || (parsed.searchParams.has("list") && !namesVideo(parsed));
	}
	if (source === "soundcloud") return parsed.pathname.includes("/sets/");
	if (source === "spotify") return /\/(playlist|album)\//.test(parsed.pathname);

	return false;
}
