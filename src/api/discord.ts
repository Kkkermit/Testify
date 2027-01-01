import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { PermissionFlagsBits } from "discord.js";
import { ApiProblem, UpstreamProblem } from "@api/errors";
import { LIMITS } from "@config/constants";
import { type DashboardUser } from "@testify/shared";

/** Discord's OAuth2 endpoints; the browser never holds a token or the client secret. */

const API = "https://discord.com/api/v10";
const SCOPES = "identify guilds";

interface OauthTokens {
	accessToken: string;
	refreshToken: string;
	expiresAt: Date;
}

/** One of the user's guilds as Discord lists it, with their permission bitfield there. */
export interface OauthGuild {
	id: string;
	name: string;
	icon: string | null;
	permissions: string;
}

interface PendingLogin {
	state: string;
	verifier: string;
	returnTo: string;
}

export function callbackUrl(baseUrl: string): string {
	return `${baseUrl.replace(/\/+$/, "")}/api/auth/callback`;
}

/** PKCE, so an authorization code leaked through a referrer or a log cannot be redeemed. */
export function startLogin(returnTo: string): PendingLogin {
	return {
		state: randomBytes(32).toString("base64url"),
		verifier: randomBytes(32).toString("base64url"),
		returnTo,
	};
}

export function authoriseUrl(clientId: string, baseUrl: string, pending: PendingLogin): string {
	const challenge = createHash("sha256").update(pending.verifier).digest("base64url");

	const query = new URLSearchParams({
		response_type: "code",
		client_id: clientId,
		scope: SCOPES,
		state: pending.state,
		redirect_uri: callbackUrl(baseUrl),
		code_challenge: challenge,
		code_challenge_method: "S256",
		// Skips the consent screen for anyone who has authorised before.
		prompt: "none",
	});

	return `https://discord.com/oauth2/authorize?${query.toString()}`;
}

/** Refuses a callback carrying somebody else's code, which would sign the victim into the attacker's account. */
export function statesMatch(fromDiscord: string, fromCookie: string): boolean {
	const left = Buffer.from(fromDiscord);
	const right = Buffer.from(fromCookie);

	return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}

interface TokenResponse {
	access_token: string;
	refresh_token: string;
	expires_in: number;
}

async function ask(path: string, init: RequestInit): Promise<Response> {
	try {
		return await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(LIMITS.externalApiTimeoutMs) });
	} catch {
		throw new UpstreamProblem(0, "Discord did not answer. Try again shortly.");
	}
}

const WRONG_SECRET =
	"DISCORD_CLIENT_SECRET is not this application's. Copy it again from the OAuth2 page of the Developer Portal.";

async function token(body: URLSearchParams): Promise<OauthTokens> {
	const response = await ask("/oauth2/token", {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body,
	});

	if (!response.ok) {
		throw new UpstreamProblem(
			response.status,
			"Discord would not complete the sign-in. Try again.",
			"Discord",
			response.status === 401 ? WRONG_SECRET : null,
		);
	}

	const data = (await response.json()) as TokenResponse;

	return {
		accessToken: data.access_token,
		refreshToken: data.refresh_token,
		expiresAt: new Date(Date.now() + data.expires_in * 1_000),
	};
}

export async function exchangeCode(
	credentials: { clientId: string; clientSecret: string; baseUrl: string },
	code: string,
	verifier: string,
): Promise<OauthTokens> {
	return token(
		new URLSearchParams({
			client_id: credentials.clientId,
			client_secret: credentials.clientSecret,
			grant_type: "authorization_code",
			code,
			redirect_uri: callbackUrl(credentials.baseUrl),
			code_verifier: verifier,
		}),
	);
}

export async function refreshTokens(
	credentials: { clientId: string; clientSecret: string },
	refreshToken: string,
): Promise<OauthTokens> {
	return token(
		new URLSearchParams({
			client_id: credentials.clientId,
			client_secret: credentials.clientSecret,
			grant_type: "refresh_token",
			refresh_token: refreshToken,
		}),
	);
}

/** A rate limit this short is waited out once rather than handed to the browser as a failure. */
export const MAX_RETRY_WAIT_MS = 3_000;

/** Discord's `Retry-After` header in milliseconds, or null when it sent none that can be read. */
function retryAfterMs(response: Response): number | null {
	const seconds = Number(response.headers.get("retry-after"));
	return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds * 1_000) : null;
}

async function authed<T>(path: string, accessToken: string): Promise<T> {
	const request = (): Promise<Response> => ask(path, { headers: { authorization: `Bearer ${accessToken}` } });
	let response = await request();

	const delay = response.status === 429 ? retryAfterMs(response) : null;
	if (delay !== null && delay <= MAX_RETRY_WAIT_MS) {
		await new Promise((resolve) => setTimeout(resolve, delay));
		response = await request();
	}

	if (response.status === 401)
		throw new ApiProblem(401, "unauthenticated", "Discord no longer accepts your sign-in. Sign in again.");
	if (!response.ok) throw new UpstreamProblem(response.status, "Discord did not answer. Try again shortly.");

	return (await response.json()) as T;
}

interface DiscordUser {
	id: string;
	username: string;
	avatar: string | null;
}

export async function fetchUser(accessToken: string): Promise<DashboardUser & { avatar: string | null }> {
	const user = await authed<DiscordUser>("/users/@me", accessToken);

	// The handle, which is unique: a display name is free text, so anybody can wear another manager's in an audit trail.
	return {
		id: user.id,
		username: user.username,
		avatar: user.avatar,
		avatarUrl: avatarUrl(user.id, user.avatar),
	};
}

export async function fetchGuilds(accessToken: string): Promise<OauthGuild[]> {
	return authed<OauthGuild[]>("/users/@me/guilds", accessToken);
}

export function avatarUrl(userId: string, avatar: string | null): string | null {
	return avatar === null ? null : `https://cdn.discordapp.com/avatars/${userId}/${avatar}.png?size=128`;
}

export function guildIconUrl(guildId: string, icon: string | null): string | null {
	return icon === null ? null : `https://cdn.discordapp.com/icons/${guildId}/${icon}.png?size=128`;
}

const MANAGES = [PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild];

/** A login-time snapshot, good enough for what to show; `requireGuild` checks live before any write. */
export function canManage(permissions: string): boolean {
	try {
		const held = BigInt(permissions);
		return MANAGES.some((flag) => (held & flag) === flag);
	} catch {
		return false;
	}
}
