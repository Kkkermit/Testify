import { DiscordAPIError, type Guild, type GuildMember, PermissionFlagsBits, RESTJSONErrorCodes } from "discord.js";
import { getHoneypot, type StoredHoneypot } from "@database/repositories/honeypotRepository";
import { canPostIn } from "@lib/discord/channels.util";
import { landingChannel } from "@lib/honeypot/honeypotInvite.util";
import {
	DEFAULT_HONEYPOT,
	type HoneypotExempt,
	honeypotExemptions,
	type HoneypotOverview,
	type HoneypotSettings,
} from "@testify/shared";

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

const TO_FALL_FOR_IT = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];

const DELETED = new Set<number | string>([RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.UnknownMessage]);

export function saysDeleted(error: unknown): boolean {
	return error instanceof DiscordAPIError && DELETED.has(error.code);
}

/** Only Discord saying it is gone counts: a channel the bot cannot read is its own problem, told apart from this one. */
async function warningStands(guild: Guild, stored: StoredHoneypot | null): Promise<boolean> {
	const { channelId, warningChannelId, warningMessageId } = stored ?? {};
	if (typeof channelId !== "string" || typeof warningMessageId !== "string") return false;
	if (warningChannelId !== channelId) return false;

	const channel = guild.channels.cache.get(channelId);
	if (channel?.isTextBased() !== true) return false;
	return channel.messages.fetch(warningMessageId).then(
		() => true,
		(error: unknown) => !saysDeleted(error),
	);
}

export async function readHoneypotOverview(guild: Guild): Promise<HoneypotOverview> {
	const stored = await getHoneypot(guild.id);
	const settings = normaliseHoneypot(stored);
	const channel = settings.channelId === null ? undefined : guild.channels.cache.get(settings.channelId);

	return {
		...settings,
		caught: stored?.caught ?? 0,
		lastCaughtAt: stored?.lastCaughtAt?.toISOString() ?? null,
		canBan: guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers) === true,
		canInvite: landingChannel(guild, settings.channelId) !== null,
		canPost: channel !== undefined && canPostIn(guild, channel.id),
		isOpen: channel?.permissionsFor(guild.roles.everyone).has(TO_FALL_FOR_IT) === true,
		warningPosted: await warningStands(guild, stored),
	};
}
