import { type Context, Hono } from "hono";
import { z } from "zod";
import { type ApiBindings, sessionOf } from "@api/context";
import {
	clearAuthCookies,
	clearOauthCookie,
	OAUTH_COOKIE,
	readCookie,
	setCsrfCookie,
	setOauthCookie,
	setSessionCookie,
} from "@api/cookies";
import {
	authoriseUrl,
	avatarUrl,
	callbackUrl,
	canManage,
	exchangeCode,
	fetchGuilds,
	fetchUser,
	guildIconUrl,
	type OauthGuild,
	refreshTokens,
	startLogin,
	statesMatch,
} from "@api/discord";
import { badRequest, unauthorised, UpstreamProblem } from "@api/errors";
import { guildLists } from "@api/guildCache";
import { requireAuth } from "@api/middleware/session";
import { missingSettings, type OauthConfig, requireOauth } from "@api/oauth";
import { parseBody, parseQuery } from "@api/validate";
import { type DashboardSession } from "@database/models/dashboardSession.schema";
import { findBlacklistEntry } from "@database/repositories/blacklistRepository";
import { accessFor } from "@database/repositories/dashboardAccessRepository";
import {
	createSession,
	deleteSession,
	deleteSessionsFor,
	readTokens,
	updateTokens,
} from "@database/repositories/dashboardSessionRepository";
import { eraseAccount } from "@lib/account";
import { ownerContacts } from "@lib/bot";
import {
	confirmsName,
	type EraseAccountAnswer,
	eraseAccountSchema,
	isAccessArea,
	type AccessArea,
	type ManageableGuild,
	type MeResponse,
	returnTo as returnToSchema,
	type SetupStatus,
} from "@testify/shared";

type ApiContext = Context<ApiBindings>;

const DAY_SECONDS = 24 * 60 * 60;
/** Discord access tokens last a week; refresh once an hour is left rather than waiting for a 401. */
const REFRESH_WITHIN_MS = 60 * 60 * 1_000;

const pendingSchema = z.object({ state: z.string().min(1), verifier: z.string().min(1), returnTo: returnToSchema });
type Pending = z.infer<typeof pendingSchema>;

const loginQuery = z.object({ returnTo: returnToSchema.optional() });
const callbackQuery = z.object({
	code: z.string().min(1).max(200).optional(),
	state: z.string().min(1).max(200).optional(),
	error: z.string().max(100).optional(),
});

export const auth = new Hono<ApiBindings>();

/** Unauthenticated: tells the sign-in page which variables are missing, never their values. */
auth.get("/setup", (context) => {
	const env = context.get("env");
	const missing = missingSettings(env);

	const body: SetupStatus = {
		configured: missing.length === 0,
		missing,
		redirectUri: callbackUrl(env.DASHBOARD_BASE_URL ?? "http://localhost:5174"),
	};

	return context.json(body);
});

auth.get("/login", (context) => {
	const oauth = requireOauth(context);
	const { returnTo } = parseQuery(context, loginQuery);

	// A cookie, so the flow survives a restart and an anonymous caller cannot fill a collection.
	const pending = startLogin(returnTo ?? "/guilds");
	setOauthCookie(context, context.get("env"), JSON.stringify(pending));

	return context.redirect(authoriseUrl(oauth.clientId, oauth.baseUrl, pending), 302);
});

auth.get("/callback", async (context) => {
	const oauth = requireOauth(context);
	const env = context.get("env");
	const query = parseQuery(context, callbackQuery);
	const pending = readPending(context);

	// One state, one use: only the flow cookie is cleared, either way, since anybody can link to a failing callback.
	clearOauthCookie(context, env);

	if (query.error !== undefined) return context.redirect(signInAgain("denied=1", pending), 302);
	if (query.code === undefined || query.state === undefined) throw badRequest("That sign-in link is incomplete.");

	// Returned rather than thrown, because `onError` would drop the cleared cookies.
	if (pending === null || !statesMatch(query.state, pending.state)) {
		// Back to an old sign-in in the browser's history lands here, and somebody still signed in has no need of the page.
		return context.redirect(
			context.get("session") === undefined ? signInAgain("error=state", pending) : "/guilds",
			302,
		);
	}

	const tokens = await exchangeCode(oauth, query.code, pending.verifier);
	const user = await fetchUser(tokens.accessToken);

	// A new sign-in replaces the one this browser held, so a copy of the old cookie signs nobody in any more.
	const previous = context.get("session");
	if (previous !== undefined) await deleteSession(previous._id);

	const issued = await createSession(
		oauth.box,
		{
			userId: user.id,
			username: user.username,
			avatar: user.avatar,
			isOwner: context.get("client").isOwner(user.id),
			accessToken: tokens.accessToken,
			refreshToken: tokens.refreshToken,
			tokenExpiresAt: tokens.expiresAt,
		},
		oauth.sessionTtlDays,
	);

	const maxAge = oauth.sessionTtlDays * DAY_SECONDS;
	setSessionCookie(context, env, issued.id, maxAge);
	setCsrfCookie(context, env, issued.csrfSecret, maxAge);

	// `returnTo` was validated as a relative path before it was ever put in the cookie.
	return context.redirect(pending.returnTo, 302);
});

auth.post("/logout", requireAuth, async (context) => {
	await deleteSession(sessionOf(context)._id);
	clearAuthCookies(context, context.get("env"));

	return context.body(null, 204);
});

/** The panic button after a leak: every browser this person is signed in on loses access at once. */
auth.post("/logout-all", requireAuth, async (context) => {
	await deleteSessionsFor(sessionOf(context).userId);
	guildLists.forget(sessionOf(context).userId);
	clearAuthCookies(context, context.get("env"));

	return context.body(null, 204);
});

/** Anybody signed in may delete what the bot keeps about them; the typed username is the confirmation. */
auth.post("/erase", requireAuth, async (context) => {
	const session = sessionOf(context);
	const body = await parseBody(context, eraseAccountSchema);
	if (!confirmsName(body.confirm, session.username, session.userId)) {
		throw badRequest("Type your username or your Discord ID exactly to confirm.");
	}

	const analytics = await eraseAccount(context.get("client"), session.userId);
	await deleteSessionsFor(session.userId);
	guildLists.forget(session.userId);
	clearAuthCookies(context, context.get("env"));

	return context.json({ analyticsLeft: analytics === "failed" } satisfies EraseAccountAnswer);
});

/** The SPA's bootstrap call; a 401 here means show the sign-in screen. */
auth.get("/me", requireAuth, async (context) => {
	const oauth = requireOauth(context);
	const client = context.get("client");
	const session = sessionOf(context);

	const blocked = await findBlacklistEntry(session.userId);
	const body: MeResponse = {
		user: { id: session.userId, username: session.username, avatarUrl: avatarUrl(session.userId, session.avatar) },
		// Read from the env per request, so removing someone from it and restarting locks them out at once.
		isOwner: client.isOwner(session.userId),
		// A blocked account can open no server, so Discord is not asked for its list.
		guilds: blocked === null ? await guildsFor(context, oauth, session) : [],
		blacklist:
			blocked === null
				? null
				: {
						reason: blocked.reason,
						since: new Date(blocked.createdAt).toISOString(),
						owners: await ownerContacts(client),
					},
	};

	return context.json(body);
});

/** The sign-in page, still knowing where the person was going when they began. */
function signInAgain(why: string, pending: Pending | null): string {
	return `/sign-in?${why}${pending === null ? "" : `&returnTo=${encodeURIComponent(pending.returnTo)}`}`;
}

function readPending(context: ApiContext): Pending | null {
	const raw = readCookie(context, context.get("env"), OAUTH_COOKIE);
	if (raw === null) return null;

	try {
		return pendingSchema.parse(JSON.parse(raw));
	} catch {
		return null;
	}
}

async function guildsFor(
	context: ApiContext,
	oauth: OauthConfig,
	session: DashboardSession,
): Promise<ManageableGuild[]> {
	const client = context.get("client");
	const owner = client.isOwner(session.userId);
	const [guilds, given] = await Promise.all([rawGuilds(oauth, session), accessFor(session.userId)]);
	// A stored grant is data, so a screen this build does not know is dropped here as `requireGuild` drops it.
	const granted = new Map(given.map((access) => [access.guildId, access.areas.filter(isAccessArea)]));

	return guilds
		.flatMap((guild) => {
			const memberCount = client.guilds.cache.get(guild.id)?.memberCount;
			const manages = owner || canManage(guild.permissions);
			// Access is to the bot's screens, so a server without the bot has nothing to give.
			const areas = manages ? null : memberCount === undefined ? undefined : granted.get(guild.id);
			if (areas === undefined) return [];
			return [toManageable(guild, memberCount, canManage(guild.permissions), areas)];
		})
		.sort((a, b) => Number(b.botPresent) - Number(a.botPresent) || a.name.localeCompare(b.name));
}

/** A recent list is reused, and one up to a quarter of an hour old stands in while Discord is refusing. */
async function rawGuilds(oauth: OauthConfig, session: DashboardSession): Promise<OauthGuild[]> {
	const fresh = guildLists.fresh(session.userId);
	if (fresh !== null) return fresh;

	try {
		const guilds = await fetchGuilds(await usableToken(oauth, session));
		guildLists.set(session.userId, guilds);
		return guilds;
	} catch (error) {
		const stale = error instanceof UpstreamProblem ? guildLists.stale(session.userId) : null;
		if (stale === null) throw error;
		return stale;
	}
}

/** A refresh spends the refresh token it sends, so requests arriving together share the one already on its way. */
const refreshing = new Map<string, Promise<string>>();

async function usableToken(oauth: OauthConfig, session: DashboardSession): Promise<string> {
	const tokens = readTokens(oauth.box, session);
	// The session secret has been rotated since they signed in, so the sealed tokens no longer open.
	if (tokens === null) throw unauthorised();

	if (session.tokenExpiresAt.getTime() - Date.now() >= REFRESH_WITHIN_MS) return tokens.accessToken;

	const pending =
		refreshing.get(session._id) ??
		refreshAccess(oauth, session._id, tokens.refreshToken).finally(() => refreshing.delete(session._id));
	refreshing.set(session._id, pending);
	return pending;
}

async function refreshAccess(oauth: OauthConfig, sessionId: string, refreshToken: string): Promise<string> {
	const refreshed = await refreshTokens(oauth, refreshToken).catch((error: unknown) => {
		if (error instanceof UpstreamProblem && error.theirs) throw error;
		// A refusal to refresh means the sign-in is over, and a 401 shows the sign-in screen rather than an error.
		throw unauthorised();
	});

	await updateTokens(oauth.box, sessionId, {
		accessToken: refreshed.accessToken,
		refreshToken: refreshed.refreshToken,
		tokenExpiresAt: refreshed.expiresAt,
	});

	return refreshed.accessToken;
}

function toManageable(
	guild: OauthGuild,
	memberCount: number | undefined,
	canInvite: boolean,
	areas: AccessArea[] | null,
): ManageableGuild {
	return {
		id: guild.id,
		name: guild.name,
		iconUrl: guildIconUrl(guild.id, guild.icon),
		memberCount: memberCount ?? null,
		botPresent: memberCount !== undefined,
		canInvite,
		areas,
	};
}
