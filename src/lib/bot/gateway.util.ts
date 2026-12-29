import { Status } from "discord.js";
import { type TestifyClient } from "@core/client";

/** How many shards are on Discord now; `client.isReady()` stays true for good once the bot has started. */
export function connectedShards(client: TestifyClient): number {
	return client.isReady() ? client.ws.shards.filter((shard) => shard.status === Status.Ready).size : 0;
}

/** Silent while the bot is connected. Nothing else logs a dropped connection that discord.js is still retrying. */
export function warnIfOffline(client: TestifyClient): void {
	if (connectedShards(client) > 0) return;
	client.logger.warn("[GATEWAY] Running, but not connected to Discord. The bot keeps trying on its own.");
}
