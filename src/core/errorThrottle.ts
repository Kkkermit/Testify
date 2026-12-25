/** Apart from everything that logs, so `errors.ts` and what it needs can hold one without importing each other. */

/** How long a signature stays collapsed before it is worth another line. */
export const SUMMARY_INTERVAL_MS = 60_000;

/** Without a bound, a failure whose message embeds a unique id would grow this map forever. */
const MAX_SIGNATURES = 500;

interface Seen {
	suppressed: number;
	lastLoggedAt: number;
}

export class ErrorThrottle {
	private readonly seen = new Map<string, Seen>();

	/** Null when this occurrence should be swallowed; otherwise how many were swallowed since the last line. */
	consider(signature: string, now = Date.now()): { suppressed: number } | null {
		const existing = this.seen.get(signature);

		if (existing === undefined) {
			if (this.seen.size >= MAX_SIGNATURES) this.sweep(now);
			this.seen.set(signature, { suppressed: 0, lastLoggedAt: now });

			return { suppressed: 0 };
		}

		if (now - existing.lastLoggedAt < SUMMARY_INTERVAL_MS) {
			existing.suppressed += 1;
			return null;
		}

		const suppressed = existing.suppressed;
		existing.suppressed = 0;
		existing.lastLoggedAt = now;

		return { suppressed };
	}

	repeats(signature: string): { repeatedSince?: number } | null {
		const verdict = this.consider(signature);
		if (verdict === null) return null;
		return verdict.suppressed > 0 ? { repeatedSince: verdict.suppressed } : {};
	}

	private sweep(now: number): void {
		for (const [signature, entry] of this.seen) {
			if (now - entry.lastLoggedAt >= SUMMARY_INTERVAL_MS) this.seen.delete(signature);
		}

		// Everything is still recent, so drop the oldest quarter rather than growing without bound.
		if (this.seen.size >= MAX_SIGNATURES) {
			const oldest = [...this.seen.entries()].sort((a, b) => a[1].lastLoggedAt - b[1].lastLoggedAt);
			for (const [signature] of oldest.slice(0, Math.ceil(MAX_SIGNATURES / 4))) this.seen.delete(signature);
		}
	}

	get size(): number {
		return this.seen.size;
	}
}
