import { MINUTE_MS } from "@config/constants";
import { type Logger } from "@core/logger";

/** One line a minute saying how many requests were turned away and why, so a burst is found without a line for each. */
export class RefusalTally {
	readonly #logger: Pick<Logger, "info">;
	readonly #counts = new Map<string, number>();

	constructor(logger: Pick<Logger, "info">) {
		this.#logger = logger;
	}

	/** True for the first of its kind this minute. */
	add(reason: string): boolean {
		if (this.#counts.size === 0) setTimeout(() => this.#tell(), MINUTE_MS).unref();

		const seen = this.#counts.get(reason) ?? 0;
		this.#counts.set(reason, seen + 1);
		return seen === 0;
	}

	#tell(): void {
		this.#logger.info(
			{ refused: Object.fromEntries(this.#counts) },
			"[API_REFUSED] Requests turned away in the last minute, by reason. LOG_LEVEL=debug names each one.",
		);
		this.#counts.clear();
	}
}
