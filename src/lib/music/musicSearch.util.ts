import { formatClock, truncate } from "@lib/format/format.util";
import { CHOICE_MAX, MUSIC_SOURCE_NAMES } from "@lib/music/music.constants";
import { type Track } from "@lib/music/music.types";

/** Feeding `/play`'s autocomplete without spawning a process for every keystroke. */

/** Below this, a search is mostly noise and costs a round trip per letter. */
const MIN_SEARCH_LENGTH = 3;

export const MAX_CHOICES = 25;

/** Long enough to cover somebody typing a title, short enough that a new upload still turns up. */
const CACHE_TTL_MS = 300_000;

/** Bounded, so a busy guild cannot grow this until the process runs out of memory. */
const CACHE_MAX_ENTRIES = 200;

export interface Choice {
	name: string;
	value: string;
}

/** One track as an autocomplete row, or null when its address will not fit; a label leads, so truncation spares it. */
export function choiceFor(track: Track, labelled = false): Choice | null {
	if (track.url.length > CHOICE_MAX) return null;

	const length = track.durationMs === null ? "live" : formatClock(track.durationMs);
	const author = track.author === null ? "" : ` · ${track.author}`;
	const tag = labelled ? MUSIC_SOURCE_NAMES[track.source] : undefined;
	const name = truncate(`${tag === undefined ? "" : `${tag} · `}${track.title}${author} (${length})`, CHOICE_MAX);

	return { name, value: track.url };
}

export function choicesFor(tracks: Track[], options: { labelled?: boolean } = {}): Choice[] {
	return tracks
		.map((track) => choiceFor(track, options.labelled === true))
		.filter((choice): choice is Choice => choice !== null)
		.slice(0, MAX_CHOICES);
}

/** Takes one from each list in turn, so the best of every service sits near the top. */
export function interleave<T>(lists: T[][]): T[] {
	const longest = Math.max(0, ...lists.map((list) => list.length));

	return Array.from({ length: longest }, (_, index) => lists.flatMap((list) => list.slice(index, index + 1))).flat();
}

/** The row offered when there is nothing better: pressing enter searches for exactly what was typed. */
export function literalChoice(query: string): Choice {
	return { name: truncate(`Search for “${query}”`, CHOICE_MAX), value: truncate(query, CHOICE_MAX) };
}

export function shouldSearch(query: string): boolean {
	return query.trim().length >= MIN_SEARCH_LENGTH;
}

interface Entry {
	choices: Choice[];
	at: number;
}

/** A bounded, expiring cache keyed on the typed text; `Map` insertion order is the eviction order. */
export class SearchCache {
	readonly #entries = new Map<string, Entry>();
	readonly #ttlMs: number;
	readonly #max: number;

	constructor(ttlMs = CACHE_TTL_MS, max = CACHE_MAX_ENTRIES) {
		this.#ttlMs = ttlMs;
		this.#max = max;
	}

	get size(): number {
		return this.#entries.size;
	}

	static key(query: string): string {
		return query.trim().toLowerCase();
	}

	get(query: string, now = Date.now()): Choice[] | null {
		const key = SearchCache.key(query);
		const entry = this.#entries.get(key);
		if (entry === undefined) return null;

		if (now - entry.at > this.#ttlMs) {
			this.#entries.delete(key);
			return null;
		}

		// Re-inserting makes this least-recently-used rather than first-in-first-out.
		this.#entries.delete(key);
		this.#entries.set(key, entry);

		return entry.choices;
	}

	/** The results for the longest earlier text this one extends, so a slow search still shows songs while typing. */
	nearest(query: string, now = Date.now()): Choice[] | null {
		const key = SearchCache.key(query);
		let best: { key: string; entry: Entry } | null = null;

		for (const [cached, entry] of this.#entries) {
			if (now - entry.at > this.#ttlMs || entry.choices.length === 0) continue;
			if (cached.length < MIN_SEARCH_LENGTH || !key.startsWith(cached) || cached === key) continue;
			if (best === null || cached.length > best.key.length) best = { key: cached, entry };
		}

		return best?.entry.choices ?? null;
	}

	set(query: string, choices: Choice[], now = Date.now()): void {
		const key = SearchCache.key(query);
		this.#entries.delete(key);
		this.#entries.set(key, { choices, at: now });

		while (this.#entries.size > this.#max) {
			const oldest = this.#entries.keys().next();
			if (oldest.done === true) break;
			this.#entries.delete(oldest.value);
		}
	}

	clear(): void {
		this.#entries.clear();
	}
}

/** Discord closes an autocomplete interaction three seconds after it was created. */
export const INTERACTION_WINDOW_MS = 3_000;

/** Room for the answer itself to reach Discord, which is a round trip rather than a local call. */
export const RESPONSE_MARGIN_MS = 800;

/** Each search is up to two yt-dlp processes, so past the first number a keystroke waits, and past the second it is not searched. */
export const SEARCHES_BEFORE_WAITING = 2;
const MAX_SEARCHES = 6;

/** Nobody types another letter this long after the last, so it is worth searching for. */
export const TYPING_PAUSE_MS = 250;

/** What is left of the window when nothing is known about the interaction's own age. */
const SEARCH_BUDGET_MS = INTERACTION_WINDOW_MS - RESPONSE_MARGIN_MS;

/** How long the interaction has been open: the larger of Discord's clock and this host's, dropping the snowflake when they disagree by more than the window. */
export function interactionAge(createdTimestamp: number, receivedAt: number, now = Date.now()): number {
	const sinceReceipt = Math.max(0, now - receivedAt);
	const sinceCreated = now - createdTimestamp;
	const plausible = sinceCreated >= 0 && sinceCreated - sinceReceipt < INTERACTION_WINDOW_MS;

	return plausible ? Math.max(sinceReceipt, sinceCreated) : sinceReceipt;
}

export function searchBudget(age: number): number {
	return Math.max(0, INTERACTION_WINDOW_MS - age - RESPONSE_MARGIN_MS);
}

/** Answering a window Discord has already closed is a refused request and a line in the log, for nothing. */
export function stillOpen(age: number): boolean {
	return age < INTERACTION_WINDOW_MS;
}

/** Which autocomplete each person is typing into now; Discord's client drops the answer to any keystroke before it. */
export class Keystrokes {
	readonly #latest = new Map<string, string>();

	/** How many people are mid-keystroke, which is what proves an answered keystroke is forgotten. */
	get size(): number {
		return this.#latest.size;
	}

	begin(typist: string, interactionId: string): void {
		this.#latest.set(typist, interactionId);
	}

	isLatest(typist: string, interactionId: string): boolean {
		return this.#latest.get(typist) === interactionId;
	}

	end(typist: string, interactionId: string): void {
		if (this.isLatest(typist, interactionId)) this.#latest.delete(typist);
	}
}

/** Resolves to `null` when the work has not finished in time, leaving it running rather than cancelling it. */
export async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
	let timer: NodeJS.Timeout | undefined;
	const deadline = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), ms);
	});

	try {
		return await Promise.race([work, deadline]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Answers autocomplete inside Discord's window; a slow search keeps running to fill the cache for the next keystroke.
 */
export class Suggester {
	readonly #cache: SearchCache;
	readonly #running = new Map<string, Promise<Choice[]>>();
	readonly #budgetMs: number;

	constructor(budgetMs = SEARCH_BUDGET_MS, cache = new SearchCache()) {
		this.#budgetMs = budgetMs;
		this.#cache = cache;
	}

	/** How many searches are still running, which is what proves a burst of keystrokes is one process. */
	get pending(): number {
		return this.#running.size;
	}

	async suggest(query: string, search: () => Promise<Choice[]>, budgetMs = this.#budgetMs): Promise<Choice[]> {
		const cached = this.#cache.get(query);
		if (cached !== null) return cached.length === 0 ? [literalChoice(query)] : cached.slice(0, MAX_CHOICES);

		const key = SearchCache.key(query);
		const running = this.#running.get(key);
		if (running !== undefined || this.#running.size < MAX_SEARCHES) {
			const finished = await within(running ?? this.#start(key, query, search), budgetMs);
			if (finished !== null && finished.length > 0) return finished.slice(0, MAX_CHOICES);
		}

		// Enter picks the first row, so what was typed stays first and the earlier results sit under it.
		return [literalChoice(query), ...(this.#cache.nearest(query) ?? [])].slice(0, MAX_CHOICES);
	}

	#start(key: string, query: string, search: () => Promise<Choice[]>): Promise<Choice[]> {
		const running = search()
			.then((choices) => {
				this.#cache.set(query, choices);
				return choices;
			})
			// A failure is not cached, so the next keystroke can try again.
			.catch((): Choice[] => [])
			.finally(() => this.#running.delete(key));

		this.#running.set(key, running);

		return running;
	}

	clear(): void {
		this.#cache.clear();
		this.#running.clear();
	}
}
