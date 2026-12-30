interface Window {
	count: number;
	resetAt: number;
}

/** Fixed-window counting in memory; the bot is one process, so nothing is shared. */
export class RateLimiter {
	private readonly windows = new Map<string, Window>();
	private readonly limit: number;
	private readonly windowMs: number;

	/** Caps the map, so a flood of one-off keys cannot grow it without limit. */
	private readonly maxKeys: number;
	private sweepAt = 0;

	constructor(options: { limit: number; windowMs: number; maxKeys?: number }) {
		this.limit = options.limit;
		this.windowMs = options.windowMs;
		this.maxKeys = options.maxKeys ?? 10_000;
	}

	check(key: string, now = Date.now()): { allowed: boolean; retryAfterMs: number } {
		const existing = this.windows.get(key);

		if (existing === undefined || existing.resetAt <= now) {
			// A key can be an address, which the privacy notice says is held no longer than its limit.
			if (now >= this.sweepAt || this.windows.size >= this.maxKeys) this.sweep(now);
			this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
			return { allowed: true, retryAfterMs: 0 };
		}

		existing.count += 1;
		return this.peek(key, now);
	}

	/** Answers like `check`, without counting. */
	peek(key: string, now = Date.now()): { allowed: boolean; retryAfterMs: number } {
		const existing = this.windows.get(key);
		if (existing === undefined || existing.resetAt <= now || existing.count <= this.limit) {
			return { allowed: true, retryAfterMs: 0 };
		}
		return { allowed: false, retryAfterMs: existing.resetAt - now };
	}

	sweep(now = Date.now()): void {
		this.sweepAt = now + this.windowMs;
		for (const [key, window] of this.windows) {
			if (window.resetAt <= now) this.windows.delete(key);
		}

		// Every key left is still live, so the oldest windows are dropped to stay under the cap.
		if (this.windows.size >= this.maxKeys) {
			const oldest = [...this.windows.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
			for (const [key] of oldest.slice(0, Math.ceil(this.maxKeys / 4))) this.windows.delete(key);
		}
	}

	get size(): number {
		return this.windows.size;
	}
}
