import { type Guild, PermissionFlagsBits } from "discord.js";
import { getHoneypot, type StoredHoneypot } from "@database/repositories/honeypotRepository";
import { canPostIn } from "@lib/discord/channels.util";
import { DEFAULT_HONEYPOT, type HoneypotOverview, type HoneypotSettings } from "@testify/shared";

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

const TO_FALL_FOR_IT = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];

export async function readHoneypotOverview(guild: Guild): Promise<HoneypotOverview> {
	const stored = await getHoneypot(guild.id);
	const settings = normaliseHoneypot(stored);
	const channel = settings.channelId === null ? undefined : guild.channels.cache.get(settings.channelId);
	const held = guild.members.me?.permissions;

	return {
		...settings,
		caught: stored?.caught ?? 0,
		lastCaughtAt: stored?.lastCaughtAt?.toISOString() ?? null,
		canBan: held?.has(PermissionFlagsBits.BanMembers) === true,
		canInvite: held?.has(PermissionFlagsBits.CreateInstantInvite) === true,
		canPost: channel !== undefined && canPostIn(guild, channel.id),
		isOpen: channel?.permissionsFor(guild.roles.everyone).has(TO_FALL_FOR_IT) === true,
		warningPosted: typeof stored?.warningMessageId === "string" && stored.warningChannelId === settings.channelId,
	};
}
