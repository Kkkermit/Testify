import { MINUTE_MS } from "@config/constants";
import { type Logger } from "@core/logger";

/** A full database stays full until someone frees space, so saying so once every ten minutes is enough. */
export const STORAGE_FULL_EVERY_MS = 10 * MINUTE_MS;

/** How far down a chain of `cause`s to look, since a repository may wrap the driver's error in its own. */
const CAUSE_DEPTH = 5;

/** Atlas's "512 MB of 512 MB" when MongoDB refused a write for being over its storage quota, else null. */
export function storageFull(reason: unknown): string | null {
	let error = reason;

	for (let depth = 0; depth < CAUSE_DEPTH && error instanceof Error; depth += 1) {
		const match = /over your space quota(?:, using ([^.]+))?/i.exec(error.message);
		if (match !== null) return match[1] ?? "over its quota";
		error = error.cause;
	}

	return null;
}

/** One warning however many jobs, requests and handlers a full database breaks, with how many it refused since. */
export class StorageFullNotice {
	private lastAt: number | null = null;
	private refused = 0;

	/** False when `reason` is not a full database, so the caller reports it as it would anything else. */
	report(logger: Pick<Logger, "warn">, scope: string, reason: unknown, now = Date.now()): boolean {
		const usage = storageFull(reason);
		if (usage === null) return false;

		if (this.lastAt !== null && now - this.lastAt < STORAGE_FULL_EVERY_MS) {
			this.refused += 1;
			return true;
		}

		logger.warn(
			{ scope, refusedSince: this.refused },
			`[DATABASE] MongoDB is full (${usage}) and refuses every write, so nothing is saved until space is freed. ` +
				"Reads still work. The Troubleshooting section of docs/hosting.md says what to do.",
		);
		this.lastAt = now;
		this.refused = 0;
		return true;
	}
}

const notice = new StorageFullNotice();

export function reportStorageFull(logger: Pick<Logger, "warn">, scope: string, reason: unknown): boolean {
	return notice.report(logger, scope, reason);
}
