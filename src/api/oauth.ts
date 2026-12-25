import { type Context } from "hono";
import { type ApiBindings } from "@api/context";
import { ApiProblem } from "@api/errors";
import { type Env } from "@config/env";
import { createSecretBox, type SecretBox } from "@lib/infra";

export interface OauthConfig {
	clientId: string;
	clientSecret: string;
	baseUrl: string;
	box: SecretBox;
	sessionTtlDays: number;
}

/** Null only while the dashboard is off, since the environment refuses to load with it on and one of these missing. */
export function oauthConfigFrom(env: Env): OauthConfig | null {
	if (env.DISCORD_CLIENT_SECRET === undefined) return null;
	if (env.DASHBOARD_BASE_URL === undefined) return null;
	if (env.DASHBOARD_SESSION_SECRET === undefined) return null;

	return {
		clientId: env.DISCORD_CLIENT_ID,
		clientSecret: env.DISCORD_CLIENT_SECRET,
		baseUrl: env.DASHBOARD_BASE_URL,
		box: createSecretBox(env.DASHBOARD_SESSION_SECRET),
		sessionTtlDays: env.DASHBOARD_SESSION_TTL_DAYS,
	};
}

/** 503 rather than 500: nothing is broken, the install is not finished. */
export function requireOauth(context: Context<ApiBindings>): OauthConfig {
	const oauth = context.get("oauth");

	if (oauth === null) {
		throw new ApiProblem(503, "setup_required", "The dashboard has not been configured yet.");
	}

	return oauth;
}
