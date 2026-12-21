import { type TestifyClient } from "@core/client";
import { isOptedOut, saveOptOut } from "@database/repositories/analyticsOptOutRepository";
import { shardlensConfigured } from "@lib/bot/shardlens.util";

/** What the usage analytics do with one person right now; `off` while the bot sends them nowhere. */
export interface AnalyticsChoice {
	optedOut: boolean;
	sending: "off" | "identified" | "hashed";
}

export async function analyticsChoice(client: TestifyClient, userId: string): Promise<AnalyticsChoice> {
	const lens = client.shardlens;
	const optedOut = await isOptedOut(userId);
	if (lens === null) return { optedOut, sending: "off" };
	// Audit mode takes effect only once the collector agrees, and until then everybody is hashed.
	return { optedOut, sending: lens.stats().mode === "audit" ? "identified" : "hashed" };
}

/** Stored before the SDK hears it, so a choice that cannot be kept is never shown as made. */
export async function chooseAnalytics(client: TestifyClient, userId: string, optedOut: boolean): Promise<void> {
	await saveOptOut(userId, optedOut);
	if (optedOut) client.shardlens?.optOut(userId);
	else client.shardlens?.optIn(userId);
}

/** What became of what the usage analytics hold about somebody; `off` only where analytics were never set up. */
export type AnalyticsErasure = "erased" | "failed" | "off";

/**
 * Asks the collector to delete what it holds about them. Analytics that were set up but did not start this run still
 * hold it, so that is `failed` too.
 */
export async function forgetInAnalytics(client: TestifyClient, userId: string): Promise<AnalyticsErasure> {
	const lens = client.shardlens;
	if (lens === null && !shardlensConfigured(client.env)) return "off";

	const erased = lens === null ? undefined : await lens.forgetUser(userId);
	if (erased !== undefined) return "erased";
	client.logger.warn(
		"[SHARDLENS] The usage analytics could not be reached to delete what they hold about somebody who asked, so they were told to run /privacy erase later.",
	);
	return "failed";
}

/** Opts them out and asks the collector to delete what it holds; `failed` means only the opt-out stuck. */
export async function eraseAnalytics(client: TestifyClient, userId: string): Promise<AnalyticsErasure> {
	await chooseAnalytics(client, userId, true);
	return forgetInAnalytics(client, userId);
}
