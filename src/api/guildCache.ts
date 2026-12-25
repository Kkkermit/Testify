import { type Guild, type GuildMember } from "discord.js";
import { type Context } from "hono";
import { type ApiBindings, guildOf, sessionOf } from "@api/context";
import { type OauthGuild } from "@api/discord";
import { memberIn } from "@lib/moderation";

/** Reused outright inside this window; Discord limits `/users/@me/guilds` tightly. */
const FRESH_MS = 30_000;
/** Served instead of an error while Discord is refusing, for up to this long after it was fetched. */
export const STALE_MS = 15 * 60_000;
const MAX_ENTRIES = 1_000;

interface Entry {
	guilds: OauthGuild[];
	at: number;
}

export class GuildListCache {
	readonly #entries = new Map<string, Entry>();

	fresh(userId: string, now = Date.now()): OauthGuild[] | null {
		const entry = this.#entries.get(userId);
		return entry !== undefined && now - entry.at < FRESH_MS ? entry.guilds : null;
	}

	stale(userId: string, now = Date.now()): OauthGuild[] | null {
		const entry = this.#entries.get(userId);
		return entry !== undefined && now - entry.at < STALE_MS ? entry.guilds : null;
	}

	set(userId: string, guilds: OauthGuild[], now = Date.now()): void {
		this.#entries.delete(userId);
		this.#entries.set(userId, { guilds, at: now });
		// A Map keeps insertion order, so the first key is the one written longest ago.
		const oldest = this.#entries.keys().next();
		if (this.#entries.size > MAX_ENTRIES && oldest.done !== true) this.#entries.delete(oldest.value);
	}

	forget(userId: string): void {
		this.#entries.delete(userId);
	}
}

export const guildLists = new GuildListCache();

/** How long Discord's word that somebody is not in a server is taken before it is asked again. */
export const ABSENT_MS = 30_000;
const MAX_ABSENT = 10_000;

/**
 * Who Discord last said is not in a server, so a signed-in stranger asking for its pages over and over does not queue
 * a request to Discord each time in front of the bot's own.
 */
export class AbsentMembers {
	readonly #until = new Map<string, number>();

	has(guildId: string, userId: string, now = Date.now()): boolean {
		const key = `${guildId}:${userId}`;
		const until = this.#until.get(key);
		if (until === undefined) return false;
		if (until > now) return true;

		this.#until.delete(key);
		return false;
	}

	add(guildId: string, userId: string, now = Date.now()): void {
		const key = `${guildId}:${userId}`;
		this.#until.delete(key);
		this.#until.set(key, now + ABSENT_MS);
		const oldest = this.#until.keys().next();
		if (this.#until.size > MAX_ABSENT && oldest.done !== true) this.#until.delete(oldest.value);
	}

	clear(): void {
		this.#until.clear();
	}
}

export const absentMembers = new AbsentMembers();

/** Whoever is signed in, as a member of the server, whose absence is remembered for a while. */
export async function callerOrNull(guild: Guild, userId: string): Promise<GuildMember | null> {
	if (absentMembers.has(guild.id, userId)) return null;

	const member = await memberIn(guild, userId);
	if (member === null) absentMembers.add(guild.id, userId);
	return member;
}

/** Whoever is asking, as a member of the server; `requireGuild` reads them for everybody but a bot owner. */
export async function askingMember(context: Context<ApiBindings>): Promise<GuildMember | null> {
	return context.get("member") ?? memberIn(guildOf(context), sessionOf(context).userId);
}
