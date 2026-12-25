import { ActivityType, type Client, Events } from "discord.js";
import { INTERVALS } from "@config/constants";
import { instanceConfig } from "@config/instance";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { publishScope } from "@core/loader";
import { readByAPerson, formatMs } from "@core/terminal";
import { botVersion, printBanner } from "@lib/bot";
import { formatNumber } from "@lib/format";

export default defineEvent({
	name: Events.ClientReady,
	once: true,
	run(client, ready: Client<true>) {
		if (readByAPerson(client.env.NODE_ENV)) {
			printBanner(client, ready, instanceConfig().defaultPrefix, publishScope(client), client.loaded);
		}

		const servers = ready.guilds.cache.size;
		const startupMs = Date.now() - client.startedAt;
		client.logger.info(
			{ version: botVersion(), servers, commands: client.commands.size, shards: client.ws.shards.size, startupMs },
			`[READY] Online and ready in ${formatMs(startupMs)}, in ${formatNumber(servers)} ${servers === 1 ? "server" : "servers"}.`,
		);

		ready.user.setStatus("online");
		rotatePresence(client, ready);
		client.timers.every("presence", INTERVALS.presenceRotationMs, () => rotatePresence(client, ready));
	},
});

function rotatePresence(client: TestifyClient, ready: Client<true>): void {
	const members = ready.guilds.cache.reduce((total, guild) => total + guild.memberCount, 0);

	const activities = [
		{ type: ActivityType.Watching, name: `${client.commands.size} commands` },
		{ type: ActivityType.Watching, name: `${ready.guilds.cache.size} servers` },
		{ type: ActivityType.Watching, name: `${members} members` },
		{ type: ActivityType.Listening, name: "/help" },
	] as const;

	const activity = activities[Math.floor(Math.random() * activities.length)];
	if (activity) ready.user.setPresence({ activities: [{ name: activity.name, type: activity.type }] });
}
