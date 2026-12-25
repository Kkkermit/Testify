import { HOUR_MS, MINUTE_MS } from "@config/constants";
import { type Logger } from "@core/logger";
import { RateLimiter } from "@core/rateLimiter";

/** One line an hour saying how many requests were turned away and why, since scanners on a public address never stop. */
export class RefusalTally {
	readonly #logger: Pick<Logger, "info">;
	readonly #counts = new Map<string, number>();
	readonly #outages = new RateLimiter({ limit: 1, windowMs: MINUTE_MS });

	constructor(logger: Pick<Logger, "info">) {
		this.#logger = logger;
	}

	add(reason: string): void {
		if (this.#counts.size === 0) setTimeout(() => this.#tell(), HOUR_MS).unref();
		this.#counts.set(reason, (this.#counts.get(reason) ?? 0) + 1);
	}

	/** Counts a service that did not answer, and is true once a minute for each. */
	outage(code: string): boolean {
		this.add(code);
		return this.#outages.check(code).allowed;
	}

	#tell(): void {
		this.#logger.info(
			{ refused: Object.fromEntries(this.#counts) },
			"[API_REFUSED] Requests turned away in the last hour, by reason. LOG_LEVEL=debug names each one.",
		);
		this.#counts.clear();
	}
}
