import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { getVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { formatNumber } from "@lib/format/format.util";
import { readMemberCounts } from "@lib/info/memberCount.util";
import { inOrder } from "@lib/infra/inOrder.util";

/** The count each server has waiting to start, which will take in whoever joins before it does. */
const waiting = new Map<string, Promise<void>>();

/** One at a time, since Discord allows a channel only two renames in ten minutes, and never more than one behind it. */
export async function syncVoiceCounters(client: TestifyClient, guild: Guild): Promise<void> {
	let next = waiting.get(guild.id);
	if (next === undefined) {
		next = inOrder(`voice-counters:${guild.id}`, () => {
			waiting.delete(guild.id);
			return renameCounters(client, guild);
		});
		waiting.set(guild.id, next);
	}
	await next;
}

async function renameCounters(client: TestifyClient, guild: Guild): Promise<void> {
	const settings = await getVoiceCounter(guild.id);
	if (!settings || (settings.memberChannelId === null && settings.botChannelId === null)) return;

	const { people, bots } = await readMemberCounts(guild);

	await Promise.all([
		rename(client, guild, settings.memberChannelId, `Members: ${formatNumber(people)}`),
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
