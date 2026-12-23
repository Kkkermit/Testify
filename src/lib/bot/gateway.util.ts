import { Status } from "discord.js";
import { type TestifyClient } from "@core/client";

/** How many shards are on Discord now; `client.isReady()` stays true for good once the bot has started. */
export function connectedShards(client: TestifyClient): number {
	return client.isReady() ? client.ws.shards.filter((shard) => shard.status === Status.Ready).size : 0;
}
