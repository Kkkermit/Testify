import { DiscordAPIError, type Guild, type GuildMember, RESTJSONErrorCodes } from "discord.js";
import { type StoredHoneypot } from "@database/repositories/honeypotRepository";
import { DEFAULT_HONEYPOT, type HoneypotExempt, honeypotExemptions, type HoneypotSettings } from "@testify/shared";

/** Reading a server's honeypot, for the watcher, the panel and the dashboard alike. */

export function normaliseHoneypot(stored: StoredHoneypot | null): HoneypotSettings {
	return {
		enabled: stored?.enabled ?? DEFAULT_HONEYPOT.enabled,
		channelId: stored?.channelId ?? null,
		exemptPermission: stored?.exemptPermission ?? DEFAULT_HONEYPOT.exemptPermission,
		cleanupHours: stored?.cleanupHours ?? DEFAULT_HONEYPOT.cleanupHours,
		message: stored?.message ?? DEFAULT_HONEYPOT.message,
	};
}

/** The owner holds every permission, so they are always let through. */
export function mayPostInTrap(member: GuildMember, exempt: HoneypotExempt): boolean {
	return member.permissions.any(honeypotExemptions(exempt));
}

export function trapChannelGone(guild: Guild, channelId: string | null): boolean {
	return channelId !== null && !guild.channels.cache.has(channelId);
}

const DELETED = new Set<number | string>([RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.UnknownMessage]);

export function saysDeleted(error: unknown): boolean {
	return error instanceof DiscordAPIError && DELETED.has(error.code);
}
