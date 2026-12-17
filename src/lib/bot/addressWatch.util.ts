/**
 * Public names the website was asked for and refused, because they are not `DASHBOARD_BASE_URL`'s. A domain pointed at
 * the bot without that variable changed shows up here, where the owner console can say what to change. Kept in memory
 * only, and only the first few names, since anybody can send a request with any name in it.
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
