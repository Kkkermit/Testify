import { HOUR_MS, MINUTE_MS } from "@config/constants";
import { type Logger } from "@core/logger";
import { RateLimiter } from "@core/rateLimiter";

/** Enough to tell what a scan was after, and short, since whoever asks chooses the words. */
const PATHS_SHOWN = 8;
const PATH_LENGTH = 60;

/** One line an hour saying how many requests were turned away and why, since scanners on a public address never stop. */
export class RefusalTally {
	readonly #logger: Pick<Logger, "info">;
	readonly #counts = new Map<string, number>();
	readonly #lookedFor = new Set<string>();
	#scannerBlocks = 0;
	readonly #outages = new RateLimiter({ limit: 1, windowMs: MINUTE_MS });

	constructor(logger: Pick<Logger, "info">) {
		this.#logger = logger;
	}

	add(reason: string): void {
		if (this.#counts.size === 0) setTimeout(() => this.#tell(), HOUR_MS).unref();
		this.#counts.set(reason, (this.#counts.get(reason) ?? 0) + 1);
	}

	/** A file only a scanner asks for. Its address is never kept with it, as the privacy notice promises. */
	probe(path: string): void {
		this.add("scanner");
		if (this.#lookedFor.size < PATHS_SHOWN) this.#lookedFor.add(path.slice(0, PATH_LENGTH));
	}

	scannerBlocked(): void {
		this.#scannerBlocks += 1;
	}

	/** Counts a service that did not answer, and is true once a minute for each. */
	outage(code: string): boolean {
		this.add(code);
		return this.#outages.check(code).allowed;
	}

	#tell(): void {
		this.#logger.info(
			{
				refused: Object.fromEntries(this.#counts),
				...(this.#lookedFor.size > 0 ? { scannerBlocks: this.#scannerBlocks, lookedFor: [...this.#lookedFor] } : {}),
			},
			"[API_REFUSED] Requests turned away in the last hour, by reason. LOG_LEVEL=debug names each one.",
		);
		this.#counts.clear();
		this.#lookedFor.clear();
		this.#scannerBlocks = 0;
	}
}
