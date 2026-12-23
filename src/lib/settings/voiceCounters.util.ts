import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { getVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { formatNumber } from "@lib/format/format.util";
import { inOrder } from "@lib/infra/inOrder.util";

/** One at a time, since Discord allows a channel only two renames in ten minutes. */
export async function syncVoiceCounters(client: TestifyClient, guild: Guild): Promise<void> {
	await inOrder(`voice-counters:${guild.id}`, () => renameCounters(client, guild));
}

async function renameCounters(client: TestifyClient, guild: Guild): Promise<void> {
	const settings = await getVoiceCounter(guild.id);
	if (!settings || (settings.memberChannelId === null && settings.botChannelId === null)) return;

	if (guild.members.cache.size < guild.memberCount) await guild.members.fetch().catch(() => null);

	const bots = guild.members.cache.filter((member) => member.user.bot).size;
	const humans = Math.max(0, guild.memberCount - bots);

	await Promise.all([
		rename(client, guild, settings.memberChannelId, `Members: ${formatNumber(humans)}`),
		rename(client, guild, settings.botChannelId, `Bots: ${formatNumber(bots)}`),
	]);
}

async function rename(client: TestifyClient, guild: Guild, channelId: string | null, name: string): Promise<void> {
	if (channelId === null) return;

	const channel = guild.channels.cache.get(channelId);
	if (!channel || channel.name === name) return;

	try {
		await channel.setName(name, "Voice counter update");
	} catch (error) {
		client.logger.debug(
			{ err: toError(error), guildId: guild.id, channelId },
			"[MEMBER_COUNT] Could not rename a counter channel, most likely because Discord rate-limits renames.",
		);
	}
}
