/**
 * Public names the website refused because they are not `DASHBOARD_BASE_URL`'s, for the owner console to point out.
 * Kept in memory, and only the first few, since anybody can send a request with any name in it.
 */

const KEPT = 20;

const seen = new Map<string, { count: number; lastAt: number }>();

/** True the first time a name is seen, which is when it is worth a line in the log. */
export function noteOtherAddress(host: string, now = Date.now()): boolean {
	const known = seen.get(host);
	if (known !== undefined) {
		known.count += 1;
		known.lastAt = now;
		return false;
	}
	if (seen.size >= KEPT) return false;

	seen.set(host, { count: 1, lastAt: now });
	return true;
}

/** The names refused, the most asked for first. */
export function otherAddresses(): { host: string; count: number; lastAt: string }[] {
	return [...seen]
		.map(([host, visit]) => ({ host, count: visit.count, lastAt: new Date(visit.lastAt).toISOString() }))
		.sort((a, b) => b.count - a.count || a.host.localeCompare(b.host));
}

/** For the tests. */
export function forgetOtherAddresses(): void {
	seen.clear();
}
