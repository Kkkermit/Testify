import { type Env } from "@config/env";
import { type AddressProblem } from "@testify/shared";

/** Where a browser opens the website, which is rarely the port the API binds; null when nothing serves it. */
export function siteUrl(env: Env): string | null {
	if (!env.DASHBOARD_ENABLED && !env.SITE_ENABLED) return null;
	// Every caller adds a path that starts with a slash, and the setting may end in one.
	return env.DASHBOARD_BASE_URL?.replace(/\/$/, "") ?? `http://${env.DASHBOARD_BIND}:${String(env.DASHBOARD_PORT)}`;
}

/** The start-up report's line for the website: where it opens, and whether the dashboard is in it. */
export function websiteLine(env: Env): string {
	const url = siteUrl(env) ?? "";
	return env.DASHBOARD_ENABLED ? url : `${url} · docs only, the dashboard is off`;
}

/** Where a browser opens the dashboard; null when it is off, however much of the website is on. */
export function dashboardUrl(env: Env): string | null {
	return env.DASHBOARD_ENABLED ? siteUrl(env) : null;
}

/** A one-line pointer at a feature's web screen, appended to its panel; null when the dashboard is off. */
export function dashboardHint(env: Env, path: string): string | null {
	const url = dashboardUrl(env);
	if (url === null) return null;

	return `You can also set this up in a browser: ${url}${path}`;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export const isLoopback = (host: string): boolean => LOOPBACK.has(host) || host.endsWith(".localhost");

/** For a link button, which Discord refuses, and the whole message with it, when only this machine could open it. */
export function dashboardLink(env: Env, path: string): string | null {
	const url = dashboardUrl(env);
	if (url === null) return null;

	const host = new URL(url).hostname.toLowerCase();
	return isLoopback(host) || host === "0.0.0.0" || !host.includes(".") ? null : `${url}${path}`;
}

/**
 * What about `DASHBOARD_BASE_URL` breaks sign-in for anybody but this machine. Discord sends a sign-in back to it, so
 * an address only this machine opens fails everywhere else, and plain http on a public name fails behind the https
 * nearly every host serves.
 */
export function addressProblems(env: Env): AddressProblem[] {
	if (!env.DASHBOARD_ENABLED || env.DASHBOARD_BASE_URL === undefined) return [];

	const url = new URL(env.DASHBOARD_BASE_URL);
	const host = url.hostname.toLowerCase();
	const problems: AddressProblem[] = [];
	if (isLoopback(host) && !isLoopback(env.DASHBOARD_BIND.toLowerCase())) problems.push("local");
	if (url.protocol === "http:" && !isLoopback(host) && host.includes(".")) problems.push("http");
	return problems;
}

/** The start-up report's line for each problem, naming what to change. */
export function addressProblemText(problem: AddressProblem, env: Env): string {
	const url = env.DASHBOARD_BASE_URL ?? "";
	return problem === "local"
		? `DASHBOARD_BASE_URL is ${url}, which only this machine opens, but the website listens on ${env.DASHBOARD_BIND} for others too. Anyone signing in from another machine fails: set it to the address they open.`
		: `DASHBOARD_BASE_URL is ${url}, plain http on a public address. If the site is served over https, as nearly every host does, sign-in fails: use https://.`;
}
