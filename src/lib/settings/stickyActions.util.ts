import { type Guild } from "discord.js";
import { removeSticky } from "@database/repositories/stickyRepository";

export async function takeDownSticky(guild: Guild, channelId: string): Promise<boolean> {
	const removed = await removeSticky(guild.id, channelId);
	if (removed === null) return false;

	const channel = guild.channels.cache.get(channelId);
	if (removed.lastMessageId !== null && channel?.isTextBased() === true) {
		await channel.messages.delete(removed.lastMessageId).catch(() => undefined);
	}
	return true;
}
