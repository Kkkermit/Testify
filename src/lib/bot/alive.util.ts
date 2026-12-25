import { type TestifyClient } from "@core/client";
import { connectedShards } from "@lib/bot/gateway.util";
import { formatDuration, formatNumber } from "@lib/format/format.util";

/** One line an hour, so a quiet log reads as a healthy bot rather than a stuck one, with what the bot did in it. */

const MB = 1024 * 1024;

const done = new Map<string, number>();

/** Counted here rather than logged one by one, since a busy server levels somebody up every few seconds. */
export function countDone(what: string, times = 1): void {
	done.set(what, (done.get(what) ?? 0) + times);
}

const counted = (count: number, one: string): string => `${formatNumber(count)} ${one}${count === 1 ? "" : "s"}`;

export function logAlive(client: TestifyClient, now = Date.now()): void {
	const { commands = 0, failed = 0, ...others } = Object.fromEntries(done);
	done.clear();

	const connected = connectedShards(client) > 0;
	const servers = client.guilds.cache.size;
	const uptimeMs = now - client.startedAt;
	const fields = {
		servers,
		commands,
		failed,
		...others,
		gatewayPingMs: connected && client.ws.ping >= 0 ? Math.round(client.ws.ping) : null,
		memoryMb: Math.round(process.memoryUsage.rss() / MB),
		uptimeMs,
		...(client.paused ? { paused: true } : {}),
	};

	if (!connected) {
		client.logger.warn(
			fields,
			`[ALIVE] Running for ${formatDuration(uptimeMs)}, but not connected to Discord. The bot keeps trying on its own.`,
		);
		return;
	}
	client.logger.info(
		fields,
		`[ALIVE] Running for ${formatDuration(uptimeMs)} in ${counted(servers, "server")}: ` +
			`${counted(commands, "command")} in the last hour, ${formatNumber(failed)} failed.`,
	);
}
