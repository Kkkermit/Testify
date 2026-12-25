import { Events, type Guild } from "discord.js";
import { defineEvent } from "@core/event";
import { purgeGuild } from "@database/repositories/guildRepository";
import { announceGuildChange } from "@lib/bot";

export default defineEvent({
	name: Events.GuildDelete,
	async run(client, guild: Guild) {
		// Neither waits on the other, so a database that is away cannot hide that the bot was removed.
		await Promise.all([announceGuildChange(client, guild, "left"), purgeGuild(guild.id)]);
	},
});
