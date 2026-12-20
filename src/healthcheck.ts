// Docker's HEALTHCHECK: exits 0 while the bot's own health route says it is connected, and 1 otherwise.
import { SECOND_MS } from "@config/constants";
import { loadEnv } from "@config/env";
import { healthUrl, isHealthy } from "@lib/bot/healthProbe.util";

const PROBE_TIMEOUT_MS = 5 * SECOND_MS;

async function probe(): Promise<boolean> {
	const url = healthUrl(loadEnv());
	// With the website and the dashboard both off there is no listener to ask, so the process being up is all there is.
	if (url === null) return true;

	try {
		const answer = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
		return answer.ok && isHealthy(await answer.json());
	} catch {
		return false;
	}
}

function answer(healthy: boolean, line: string): void {
	process.stdout.write(`${line}\n`);
	process.exit(healthy ? 0 : 1);
}

void probe().then(
	(healthy) => {
		answer(healthy, healthy ? "healthy" : "unhealthy");
	},
	() => {
		answer(false, "unhealthy: the environment is invalid, and starting the bot says why");
	},
);
