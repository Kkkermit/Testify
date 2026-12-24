import { type Guild, PermissionFlagsBits } from "discord.js";
import { type TestifyClient } from "@core/client";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { getHoneypot, type StoredHoneypot } from "@database/repositories/honeypotRepository";
import { canPostIn } from "@lib/discord/channels.util";
import { landingChannel } from "@lib/honeypot/honeypotInvite.util";
import { normaliseHoneypot, saysDeleted } from "@lib/honeypot/honeypotSettings.util";
import { placesOf } from "@lib/settings/featureStatus.util";
import { type HoneypotOverview, resolveEnabled } from "@testify/shared";

/** What the panel and the dashboard say about a trap, and what is stopping it. */

const TO_FALL_FOR_IT = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];

/** Another feature that is on and works in the channel, whose members would be removed for using it. */
export async function otherFeatureIn(guild: Guild, channelId: string): Promise<HoneypotOverview["usedBy"]> {
	const features = await placesOf(guild, (guild.client as TestifyClient).featuresOff);
	const found = features.find(
		({ key, enabled, places }) =>
			key !== "honeypot" && enabled && places.some((place) => place.channelId === channelId),
	);
	return found === undefined ? null : { key: found.key, label: found.label };
}

async function catchHasNoPost(guild: Guild): Promise<boolean> {
	const events = resolveEnabled((await getAuditLogConfig(guild.id))?.enabledLogs ?? []);
	return events.length > 0 && !events.includes("honeypotCatch");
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
		usedBy: settings.channelId === null ? null : await otherFeatureIn(guild, settings.channelId),
		catchHasNoPost: await catchHasNoPost(guild),
	};
}
