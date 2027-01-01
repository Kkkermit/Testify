import { DAY_MS, HOUR_MS } from "@config/constants";
import { ErrorThrottle } from "@core/errorThrottle";
import { type Logger } from "@core/logger";

/** Short, since whoever asks chooses the words. */
const PATHS_SHOWN = 8;
const PATH_LENGTH = 60;

/** One line a day for what was turned away, since scanners never stop, or within the hour once one has been blocked. */
export class RefusalTally {
	readonly #logger: Pick<Logger, "info">;
	readonly #counts = new Map<string, number>();
	readonly #lookedFor = new Set<string>();
	readonly #outages = new ErrorThrottle();
	#since = 0;
	#timer: NodeJS.Timeout | undefined;

	constructor(logger: Pick<Logger, "info">) {
		this.#logger = logger;
	}

	add(reason: string): void {
		if (this.#counts.size === 0) {
			this.#since = Date.now();
			this.#tellIn(DAY_MS);
		}
		if (reason === "scanner_blocked" && !this.#counts.has(reason)) this.#tellIn(HOUR_MS);
		this.#counts.set(reason, (this.#counts.get(reason) ?? 0) + 1);
	}

	/** Never takes the address, which the privacy notice says is not written down. */
	probe(path: string): void {
		this.add("scanner");
		if (this.#lookedFor.size < PATHS_SHOWN) this.#lookedFor.add(path.slice(0, PATH_LENGTH));
	}

	/** Counts a service that did not answer, and is true when that answer is worth another warning. */
	outage(code: string, answer: string): boolean {
		this.add(code);
		return this.#outages.consider(answer) !== null;
	}

	/** Called at shutdown too, or every deploy would lose the count. */
	tell(): void {
		clearTimeout(this.#timer);
		if (this.#counts.size === 0) return;

		this.#logger.info(
			{
				refused: Object.fromEntries(this.#counts),
				...(this.#lookedFor.size > 0 ? { lookedFor: [...this.#lookedFor] } : {}),
				spanMs: Date.now() - this.#since,
			},
			"[API_REFUSED] Requests the website refused or could not finish, counted by reason. Scanners are normal on a public address. LOG_LEVEL=debug shows each refusal.",
		);
		this.#counts.clear();
		this.#lookedFor.clear();
	}

	#tellIn(ms: number): void {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.tell(), ms);
		this.#timer.unref();
	}
}
