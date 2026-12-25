import { PermissionFlagsBits } from "discord.js";
import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings } from "@api/context";
import { readCookie, SESSION_COOKIE, setSessionCookies } from "@api/cookies";
import { databaseAway, forbidden, notFound, notInGuild, unauthorised } from "@api/errors";
import { memberOrNull } from "@api/guildCache";
import { accessOpens } from "@api/middleware/access";
import { requireOauth } from "@api/oauth";
import { DAY_MS, MINUTE_MS } from "@config/constants";
import { reportStorageFull } from "@core/storageFull";
import { databaseLost } from "@database/connection";
import { findAccess } from "@database/repositories/dashboardAccessRepository";
import { findSession, touchSession } from "@database/repositories/dashboardSessionRepository";
import { isAccessArea } from "@testify/shared";

/** How far a session's end may fall behind, so a screen's dozen requests do not each write to the database. */
const EXTEND_EVERY_MS = 5 * MINUTE_MS;

/** Attaches the session when there is one; `requireAuth` is what refuses. */
export const loadSession = createMiddleware<ApiBindings>(async (context, next) => {
	const id = readCookie(context, context.get("env"), SESSION_COOKIE);

	if (id !== null && id !== "" && context.get("oauth") !== null) {
		if (databaseLost()) throw databaseAway();
		const session = await findSession(id);

		if (session !== null) {
			context.set("session", session);
			const { sessionTtlDays } = requireOauth(context);

			if (Math.abs(Date.now() + sessionTtlDays * DAY_MS - session.expiresAt.getTime()) >= EXTEND_EVERY_MS) {
				// The cookies too, or the browser drops them that many days after the sign-in however much it is used.
				setSessionCookies(context, context.get("env"), id, session.csrfSecret, sessionTtlDays);
				await touchSession(session._id, sessionTtlDays).catch((error: unknown) => {
					// A full database still reads, so the page still opens.
					if (!reportStorageFull(context.get("client").logger, "API", error)) throw error;
				});
			}
		}
	}

	await next();
});

export const requireAuth = createMiddleware<ApiBindings>(async (context, next) => {
	if (context.get("session") === undefined) throw unauthorised();
	await next();
});

/** The security boundary: the guild id comes from the path parameter and nowhere else. */
export const requireGuild = createMiddleware<ApiBindings>(async (context, next) => {
	const session = context.get("session");
	if (session === undefined) throw unauthorised();

	const guildId = context.req.param("guildId") ?? "";
	if (!/^\d{17,20}$/.test(guildId)) throw notFound("bad_guild_id", "That is not a server ID.");

	// A sub-app guards itself as well as sitting under `guilds`, so a second pass on one request has nothing to add.
	if (context.get("guild")?.id === guildId) {
		await next();
		return;
	}

	// Whether the bot is in a guild is not a secret, so the refusal offers an invite.
	const guild = context.get("client").guilds.cache.get(guildId);
	if (guild === undefined) throw notInGuild();

	const isOwner = context.get("client").isOwner(session.userId);

	if (!isOwner) {
		// Live on every request, so somebody demoted since signing in loses access on their next click.
		const member = await memberOrNull(guild, session.userId);
		if (member === null) throw forbidden("not_a_member", "You are not in that server.");

		if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) {
			// Read on every request, so access taken away is gone on the next click.
			const access = await findAccess(guildId, session.userId);
			if (access === null) {
				throw forbidden("missing_manage_guild", "You need Manage Server in that server, or access from its admins.");
			}
			// The record is read as data, so a screen this build does not know is dropped rather than trusted.
			const areas = access.areas.filter(isAccessArea);
			if (!accessOpens(areas, context.req.method, context.req.path, guildId)) {
				throw forbidden("not_granted", "Your access to that server does not include this.");
			}
			context.set("areas", areas);
		}

		context.set("member", member);
	}

	context.set("guild", guild);
	context.set("isOwner", isOwner);
	await next();
});

/** Whether the caller holds a live session belonging to a bot owner, for a path `loadSession` does not run on. */
export async function signedInOwner(context: Context<ApiBindings>): Promise<boolean> {
	const id = readCookie(context, context.get("env"), SESSION_COOKIE);
	if (id === null || id === "" || context.get("oauth") === null) return false;

	// A lookup that fails refuses like any other, so the file never answers differently from one that is missing.
	const session = await findSession(id).catch(() => null);
	return session !== null && context.get("client").isOwner(session.userId);
}

/** Ownership is read from the env per request, never off the session document. */
export const requireOwner = createMiddleware<ApiBindings>(async (context, next) => {
	const session = context.get("session");
	if (session === undefined) throw unauthorised();

	// 404 rather than 403: a manager has no business learning that an owner console exists here.
	if (!context.get("client").isOwner(session.userId)) throw notFound();

	await next();
});
