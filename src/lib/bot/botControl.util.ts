import { ActivityType, type PresenceStatusData } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { connectedShards } from "@lib/bot/gateway.util";
import { type BotControlState, type GatewayState } from "@testify/shared";

/** Pausing and resuming the bot without ending the process the dashboard is served from. */

function gatewayStateOf(client: TestifyClient): GatewayState {
	if (client.paused) return "paused";

	return connectedShards(client) > 0 ? "online" : "connecting";
}

export function controlState(client: TestifyClient): BotControlState {
	return {
		gateway: gatewayStateOf(client),
		since: client.pausedAt === null ? null : new Date(client.pausedAt).toISOString(),
		guilds: client.guilds.cache.size,
		// -1 is discord.js's not-measured-yet.
		pingMs: connectedShards(client) > 0 && client.ws.ping >= 0 ? Math.round(client.ws.ping) : null,
	};
}

/** Invisible is the closest Discord has to offline; the refusal in `checkCommand` is what actually stops the bot. */
export function pause(client: TestifyClient, now = Date.now()): BotControlState {
	client.paused = true;
	client.pausedAt = now;

	setPresence(client, "invisible", "paused from the dashboard");
	client.logger.warn("[CONTROL] The bot was paused from the dashboard. No commands will run until it is resumed.");

	return controlState(client);
}

export function resume(client: TestifyClient): BotControlState {
	client.paused = false;
	client.pausedAt = null;

	setPresence(client, "online", "/help");
	client.logger.info("[CONTROL] The bot was resumed from the dashboard.");

	return controlState(client);
}

/** Presence is a nicety, and a bot that cannot set it is still correctly paused. */
function setPresence(client: TestifyClient, status: PresenceStatusData, name: string): void {
	try {
		client.user?.setPresence({ status, activities: [{ name, type: ActivityType.Custom }] });
	} catch (error) {
		client.logger.debug({ err: toError(error) }, "[CONTROL] Could not change the status Discord shows for the bot.");
	}
}
