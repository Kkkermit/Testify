import { DiscordAPIError, type Guild, type GuildBan, RESTJSONErrorCodes } from "discord.js";
import { UserFacingError } from "@core/errors";
import { deactivateSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { formatDurationLong } from "@lib/format/format.util";
import { inOrder } from "@lib/infra/inOrder.util";
import { auditReason, unlessUnknown } from "@lib/moderation/moderationActions.util";

/** One ban, softban or unban of the same person at a time, so none lifts or shortens a ban given a moment before. */
export async function banInOrder<T>(guildId: string, userId: string, work: () => Promise<T>): Promise<T> {
	return inOrder(`ban:${guildId}:${userId}`, work);
}

/** Asked of Discord and kept out of the cache, which is wrong until the gateway catches up with the last ban or unban. */
export async function banOn(guild: Guild, userId: string): Promise<GuildBan | null> {
	return unlessUnknown(guild.bans.fetch({ user: userId, force: true, cache: false }), RESTJSONErrorCodes.UnknownBan);
}

/** Discord never answered, so nobody knows whether it did what it was asked. */
export class NoAnswer extends UserFacingError {}

/** Discord can do what it was asked and never say so, so it is asked again before anybody is told that it failed. */
export async function confirmed(work: Promise<unknown>, isDone: () => Promise<boolean>): Promise<void> {
	try {
		await work;
	} catch (error) {
		if (error instanceof DiscordAPIError) throw error;

		const done = await isDone().catch(() => null);
		if (done === null) {
			throw new NoAnswer(
				"Discord did not answer, so I cannot tell whether that went through. Look in Server Settings before you try again.",
			);
		}
		if (!done) throw new UserFacingError("Discord is not answering, so nothing was done. Try again in a moment.");
	}
}

export async function giveBan(guild: Guild, userId: string, reason: string, deleteMessageSeconds = 0): Promise<void> {
	await confirmed(
		guild.members.ban(userId, { reason: auditReason(reason), deleteMessageSeconds }),
		async () => (await banOn(guild, userId)) !== null,
	);
}

/** How the reason for every ban of the honeypot's own starts, which is what tells one from a moderator's. */
export const HONEYPOT_BAN = "Caught by the honeypot";

export function softbanReason(moderator: string, durationMs: number, reason: string): string {
	return `${moderator} (softban ${formatDurationLong(durationMs)}): ${reason}`;
}

function endsByItself({ reason }: GuildBan): boolean {
	return reason?.startsWith(HONEYPOT_BAN) === true || /^.{1,40} \(softban [^)]+\): /.test(reason ?? "");
}

/** An unban's event can arrive after the next ban. A softban given since keeps its record; any other ban outlasts it. */
export async function closeLiftedSoftban(guild: Guild, userId: string): Promise<void> {
	await banInOrder(guild.id, userId, async () => {
		if ((await getActiveSoftban(guild.id, userId)) === null) return;

		// A bot that may not look has softbanned nobody since. With no answer the record stays, for the softban job.
		const ban = await banOn(guild, userId).catch((error: unknown) =>
			error instanceof DiscordAPIError ? null : undefined,
		);
		if (ban === null || (ban !== undefined && !endsByItself(ban))) await deactivateSoftban(guild.id, userId);
	});
}
