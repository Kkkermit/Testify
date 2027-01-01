import { DiscordAPIError, type Guild, type GuildMember, HTTPError, RESTJSONErrorCodes } from "discord.js";
import { type ContentfulStatusCode } from "hono/utils/http-status";
import { botName } from "@core/brand";
import { databaseDown } from "@core/databaseDown";
import { UserFacingError } from "@core/errors";
import { say } from "@core/language";
import { storageFull } from "@core/storageFull";
import { readerSees } from "@lib/discord";
import { type ApiErrorBody } from "@testify/shared";

export interface ApiIssue {
	path: string;
	message: string;
}

/**
 * A refusal with a status. `code` is what the SPA branches on and stays stable; `message` is shown to a person and
 * never carries a stack or a path.
 */
export class ApiProblem extends Error {
	readonly status: ContentfulStatusCode;
	readonly code: string;
	readonly issues: ApiIssue[];
	/** Set on the response by the error boundary, which builds a fresh one and would otherwise drop them. */
	readonly headers: Record<string, string>;

	constructor(
		status: ContentfulStatusCode,
		code: string,
		message: string,
		issues: ApiIssue[] = [],
		headers: Record<string, string> = {},
	) {
		super(message);
		this.name = "ApiProblem";
		this.status = status;
		this.code = code;
		this.issues = issues;
		this.headers = headers;
	}
}

export class UpstreamProblem extends ApiProblem {
	/** What the service answered, so a log line can tell a rate limit from an outage; 0 when it did not answer. */
	readonly upstreamStatus: number;
	readonly service: "Discord" | "GitHub";
	/** What the host can do about it, for the log only; the reader sees `message`. */
	readonly advice: string | null;

	constructor(
		upstreamStatus: number,
		message: string,
		service: "Discord" | "GitHub" = "Discord",
		advice: string | null = null,
	) {
		super(502, service === "Discord" ? "discord_unreachable" : "github_unreachable", message);
		this.name = "UpstreamProblem";
		this.upstreamStatus = upstreamStatus;
		this.service = service;
		this.advice = advice;
	}

	/** No answer, a limit or a 5xx is the service's to put right; any other answer is about what was asked. */
	get theirs(): boolean {
		return this.upstreamStatus === 0 || this.upstreamStatus === 429 || this.upstreamStatus >= 500;
	}
}

export function problemBody(problem: ApiProblem): ApiErrorBody {
	return {
		error: {
			code: problem.code,
			message: problem.message,
			...(problem.issues.length > 0 ? { issues: problem.issues } : {}),
		},
	};
}

export const badRequest = (message: string, issues: ApiIssue[] = []): ApiProblem =>
	new ApiProblem(400, "invalid", message, issues);

export const unauthorised = (): ApiProblem =>
	new ApiProblem(401, "unauthenticated", "You are not signed in, or your session has expired. Sign in again.");

export const forbidden = (code: string, message: string): ApiProblem => new ApiProblem(403, code, message);

export const notFound = (code = "not_found", message = "There is nothing at that address."): ApiProblem =>
	new ApiProblem(404, code, message);

/** A switched-off feature's routes answer as missing rather than as refused, whoever asks. */
export const featureOff = (): ApiProblem => notFound("feature_off", "That part of the bot is switched off.");

export const notInGuild = (): ApiProblem => notFound("guild_not_found", `${botName()} is not in that server.`);

export const tooManyRequests = (retryAfterSeconds: number, code = "rate_limited"): ApiProblem =>
	new ApiProblem(
		429,
		code,
		`Too many requests. Try again in ${String(retryAfterSeconds)} second${retryAfterSeconds === 1 ? "" : "s"}.`,
		[],
		{ "Retry-After": String(retryAfterSeconds) },
	);

export const databaseAway = (): ApiProblem =>
	new ApiProblem(
		503,
		"database_unreachable",
		`${botName()} cannot reach its database right now. Try again in a minute.`,
	);

const databaseFull = (): ApiProblem => new ApiProblem(503, "database_full", say("en", "storageFull"));

/** Discord turning the bot away in a server is the server's to fix, not a bug, whatever route ran into it. */
const REFUSED_THE_BOT = new Set<number | string>([
	RESTJSONErrorCodes.MissingAccess,
	RESTJSONErrorCodes.MissingPermissions,
]);

/** What Discord answers about something deleted that the bot has not heard about yet, as while it is paused. */
const GONE = new Set<number | string>([
	RESTJSONErrorCodes.UnknownChannel,
	RESTJSONErrorCodes.UnknownMember,
	RESTJSONErrorCodes.UnknownMessage,
	RESTJSONErrorCodes.UnknownRole,
]);

const discordAway = (status: number): UpstreamProblem =>
	new UpstreamProblem(status, "Discord is not answering right now. Try again in a moment.");

/** The connection failed or timed out before any answer; the database's own such errors are read before this. */
function unanswered(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const code = "code" in error ? String(error.code) : "";
	return error.name === "AbortError" || /^(?:UND_ERR_|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|E\w+UNREACH$)/.test(code);
}

/** A command may mention a channel, which Discord draws as its name only to somebody who can see it. */
function namingChannels(message: string, guild: Guild | undefined, reader: GuildMember | undefined): string {
	return message.replace(/<#(\d+)>/g, (mention, id: string) => {
		const channel = guild?.channels.cache.get(id);
		if (channel === undefined) return mention;
		return readerSees(channel, reader) ? `#${channel.name}` : "a channel you cannot see";
	});
}

/** Discord draws a refusal's bold and code marks; the page shows words as they come, so it is sent them without. */
export function withoutMarks(message: string): string {
	return message.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
}

/**
 * A refusal keeps its status and wording, a `UserFacingError` is a 400, Discord's own trouble is said to be Discord's,
 * and anything else is a bug the caller learns nothing about.
 */
export function asProblem(error: unknown, guild?: Guild, reader?: GuildMember): ApiProblem {
	if (error instanceof ApiProblem) return error;
	if (error instanceof UserFacingError) {
		return badRequest(namingChannels(withoutMarks(error.message), guild, reader));
	}
	if (error instanceof DiscordAPIError && REFUSED_THE_BOT.has(error.code)) {
		return forbidden(
			"bot_missing_permission",
			`Discord refused, because ${botName()} is missing a permission or cannot see the channel for that in this server.`,
		);
	}
	if (databaseDown(error)) return databaseAway();
	if (storageFull(error) !== null) return databaseFull();
	if (error instanceof DiscordAPIError && GONE.has(error.code)) {
		return notFound("gone_from_discord", "Discord says that is no longer there. Reload the page and try again.");
	}
	if (error instanceof HTTPError && error.status >= 500) return discordAway(error.status);
	if (unanswered(error)) return discordAway(0);

	return new ApiProblem(
		500,
		"internal",
		"Something went wrong in the bot. Try again, and report it if it keeps happening.",
	);
}
