import { ChannelType, type Guild, type GuildBasedChannel, type Invite, PermissionFlagsBits } from "discord.js";
import { DAY_MS, SECOND_MS } from "@config/constants";
import { HONEYPOT_LIMITS } from "@testify/shared";

/** The way back sent to whoever the honeypot removes: one invite, for one use. */

const TO_INVITE = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.CreateInstantInvite];

/** Where the invite back leads: the rules or system channel when everybody can see it, and never the trap. */
export function landingChannel(guild: Guild, trapId: string | null): GuildBasedChannel | null {
	const me = guild.members.me;
	if (me === null) return null;

	const ordinary = [...guild.channels.cache.values()]
		.filter((channel) => channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement)
		.sort((a, b) => a.rawPosition - b.rawPosition);

	return (
		[guild.rulesChannel, guild.systemChannel, ...ordinary].find(
			(channel) =>
				channel !== null &&
				channel.id !== trapId &&
				channel.permissionsFor(guild.roles.everyone).has(PermissionFlagsBits.ViewChannel) &&
				channel.permissionsFor(me).has(TO_INVITE),
		) ?? null
	);
}

export async function createWayBack(guild: Guild, trapId: string, username: string): Promise<Invite | null> {
	const channel = landingChannel(guild, trapId);
	if (channel === null) return null;

	return guild.invites
		.create(channel.id, {
			maxUses: 1,
			maxAge: (HONEYPOT_LIMITS.inviteDays * DAY_MS) / SECOND_MS,
			unique: true,
			reason: `Honeypot: a way back for ${username}`,
		})
		.catch(() => null);
}
