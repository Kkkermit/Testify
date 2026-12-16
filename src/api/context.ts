import { type Guild, type GuildMember } from "discord.js";
import { type Context } from "hono";
import { notInGuild, unauthorised } from "@api/errors";
import { type OauthConfig } from "@api/oauth";
import { type Env } from "@config/env";
import { type TestifyClient } from "@core/client";
import { type DashboardSession } from "@database/models/dashboardSession.schema";
import { type AccessArea } from "@testify/shared";

export interface ApiBindings {
	Variables: {
		client: TestifyClient;
		env: Env;
		/** Null while the install is unfinished, which is a setup screen rather than an error. */
		oauth: OauthConfig | null;
		/** Set by the session middleware once one is proven. Absent means the caller is not signed in. */
		session?: DashboardSession;
		guild?: Guild;
		/** Absent for a bot owner, who is not necessarily in the guild at all. */
		member?: GuildMember;
		isOwner?: boolean;
		/** The screens a person without Manage Server was given; absent for anybody who sees every screen. */
		areas?: readonly AccessArea[];
	};
}

/** The guild `requireGuild` authorised, and the only one a handler may act on; without it the route is miswired. */
export function guildOf(context: Context<ApiBindings>): Guild {
	const guild = context.get("guild");
	if (guild === undefined) throw notInGuild();

	return guild;
}

export function guildIdOf(context: Context<ApiBindings>): string {
	return guildOf(context).id;
}

/** The person reading, as the permission rules want them; a bot owner need not be in the server, so has none. */
export function readerOf(context: Context<ApiBindings>): GuildMember | undefined {
	return context.get("isOwner") === true ? undefined : context.get("member");
}

/** Null for somebody who sees every screen, otherwise the screens they were given. */
export function areasOf(context: Context<ApiBindings>): readonly AccessArea[] | null {
	return context.get("areas") ?? null;
}

/** Whether the reader may see a part that belongs to this screen, wherever the part is drawn. */
export function opensArea(context: Context<ApiBindings>, area: AccessArea): boolean {
	const areas = areasOf(context);
	return areas === null || areas.includes(area);
}

/** The signed-in session, for a route behind `requireAuth`; a 401 is the only answer without one. */
export function sessionOf(context: Context<ApiBindings>): DashboardSession {
	const session = context.get("session");
	if (session === undefined) throw unauthorised();

	return session;
}

export function actorOf(context: Context<ApiBindings>): { id: string; name: string } {
	const session = context.get("session");
	return { id: session?.userId ?? "", name: session?.username ?? "a server manager" };
}
