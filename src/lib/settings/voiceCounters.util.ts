import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError, UserFacingError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { getVoiceCounter, setVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { formatNumber } from "@lib/format/format.util";
import { readMemberCounts } from "@lib/info/memberCount.util";
import { inOrder } from "@lib/infra/inOrder.util";
import { type VoiceStatsPatch } from "@testify/shared";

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

const throttle = new ErrorThrottle();

/** Not waited for, since Discord can hold a rename back for ten minutes. */
export function refreshVoiceCounters(client: TestifyClient, guild: Guild): void {
	void syncVoiceCounters(client, guild).catch((error: unknown) => {
		if (reportDatabaseTrouble(client.logger, "MEMBER_COUNT", error)) return;
		const err = toError(error);
		const repeats = throttle.repeats(`${guild.id}:${err.message}`);
		if (repeats === null) return;
		client.logger.warn(
			{ err, guildId: guild.id, ...repeats },
			"[MEMBER_COUNT] Could not bring the counter channels up to date. They are tried again when somebody joins or leaves.",
		);
	});
}

export async function saveVoiceCounters(client: TestifyClient, guild: Guild, patch: VoiceStatsPatch): Promise<void> {
	const { memberChannelId, botChannelId } = { ...(await getVoiceCounter(guild.id)), ...patch };
	if (memberChannelId && memberChannelId === botChannelId) {
		throw new UserFacingError("That channel already shows the other count.");
	}

	await setVoiceCounter(guild.id, patch);
	refreshVoiceCounters(client, guild);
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
