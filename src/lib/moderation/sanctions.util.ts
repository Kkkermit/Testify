import {
	DiscordAPIError,
	type EmbedBuilder,
	type Guild,
	type GuildMember,
	RESTJSONErrorCodes,
	type User,
} from "discord.js";
import { DAY_MS, SECOND_MS } from "@config/constants";
import { strings } from "@config/strings";
import { theme } from "@config/theme";
import { UserFacingError } from "@core/errors";
import { createSoftban, deactivateSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { appealFields } from "@lib/appeals/appealLink.util";
import { parseDuration } from "@lib/format/duration.util";
import { discordTime, escapeMarkdown } from "@lib/format/format.util";
import { banInOrder, banOn, confirmed, giveBan, NoAnswer, softbanReason } from "@lib/moderation/bans.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import {
	actionEmbed,
	auditReason,
	dmEmbed,
	lengthFields,
	memberIn,
	notifyTarget,
} from "@lib/moderation/moderationActions.util";

/** Kicking, banning and timing out, shared by the commands and the dashboard so each checks, notifies and records the same way. */

interface Sanctioned {
	notified: boolean;
	/** Null when the case could not be written, which never undoes the action. */
	caseNumber: number | null;
}

interface Moderator {
	id: string;
	name: string;
}

export function moderatorOf(user: { id: string; username: string }): Moderator {
	return { id: user.id, name: user.username };
}

/** Discord's ceiling on a timeout. */
const MAX_TIMEOUT_MS = 28 * DAY_MS;

const MAX_SOFTBAN_MS = 5 * 365 * DAY_MS;

export const NOT_BANNED = "That user is not banned in this server.";

/** Somebody else may have got there first, which is for the moderator to know rather than a fault. */
async function unlessBeaten(action: Promise<unknown>): Promise<void> {
	try {
		await action;
	} catch (error) {
		const code = error instanceof DiscordAPIError ? error.code : null;
		if (code === RESTJSONErrorCodes.UnknownMember) throw new UserFacingError(strings.moderation.memberNotFound);
		if (code === RESTJSONErrorCodes.UnknownBan) throw new UserFacingError(NOT_BANNED);
		throw error;
	}
}

async function numbered(...[guild, input]: Parameters<typeof recordCase>): Promise<{ caseNumber: number | null }> {
	return { caseNumber: (await recordCase(guild, input))?.number ?? null };
}

/** The note goes first, because once they are out the bot can no longer reach them, and is taken back if they stay. */
async function removeWithNote(
	member: GuildMember | null,
	note: EmbedBuilder,
	remove: () => Promise<void>,
): Promise<boolean> {
	const sent = member === null ? null : await notifyTarget(member.user, note);
	try {
		await remove();
	} catch (error) {
		if (!(error instanceof NoAnswer)) await sent?.delete().catch(() => undefined);
		throw error;
	}
	return sent !== null;
}

export async function kickMember(
	guild: Guild,
	member: GuildMember,
	moderator: Moderator,
	reason: string,
): Promise<Sanctioned> {
	if (!member.kickable) throw new UserFacingError(strings.moderation.notModeratable);

	const note = dmEmbed({
		action: `kicked from ${escapeMarkdown(guild.name)}`,
		emoji: theme.emoji.moderation,
		guild,
		moderator: { username: moderator.name },
		reason,
	});
	const hasGone = async (): Promise<boolean> => (await memberIn(guild, member.id, true)) === null;
	const notified = await removeWithNote(member, note, () =>
		unlessBeaten(confirmed(member.kick(auditReason(`${moderator.name}: ${reason}`)), hasGone)),
	);
	return { notified, ...(await numbered(guild, { action: "kick", user: member.user, moderator, reason })) };
}

/** Works on somebody who has already left, which a kick cannot cover, and makes a softban permanent. */
export async function banUser(
	guild: Guild,
	user: User,
	member: GuildMember | null,
	moderator: Moderator,
	reason: string,
	deleteDays = 0,
): Promise<Sanctioned> {
	if (member !== null && !member.bannable) throw new UserFacingError(strings.moderation.notModeratable);

	return banInOrder(guild.id, user.id, async () => {
		if ((await standingBan(guild, user.id)) === "permanent") {
			throw new UserFacingError("That user is already banned.");
		}

		const note = dmEmbed({
			action: `banned from ${escapeMarkdown(guild.name)}`,
			emoji: theme.emoji.moderation,
			guild,
			moderator: { username: moderator.name },
			reason,
			extra: member === null ? [] : await appealFields(guild),
		});
		const notified = await removeWithNote(member, note, () =>
			giveBan(guild, user.id, `${moderator.name}: ${reason}`, (deleteDays * DAY_MS) / SECOND_MS),
		);
		await deactivateSoftban(guild.id, user.id);

		return { notified, ...(await numbered(guild, { action: "ban", user, moderator, reason })) };
	});
}

async function standingBan(guild: Guild, userId: string): Promise<"permanent" | "softban" | null> {
	if ((await banOn(guild, userId)) === null) return null;
	return (await getActiveSoftban(guild.id, userId)) === null ? "permanent" : "softban";
}

/** Recorded before the ban, so one that cannot be saved bans nobody rather than banning them with no end. */
export async function softbanUser(
	guild: Guild,
	user: User,
	member: GuildMember | null,
	moderator: Moderator,
	durationMs: number,
	reason: string,
): Promise<Sanctioned & { expiresAt: Date }> {
	if (durationMs <= 0) throw new UserFacingError("That duration is not valid. Try something like `12h` or `7d`.");
	if (durationMs > MAX_SOFTBAN_MS) {
		throw new UserFacingError("A softban can last five years at most. Use `/ban` for longer.");
	}
	if (member !== null && !member.bannable) throw new UserFacingError(strings.moderation.notModeratable);

	return banInOrder(guild.id, user.id, async () => {
		const standing = await standingBan(guild, user.id);
		if (standing === "permanent") {
			throw new UserFacingError("That user is already banned for good. Lift that with `/unban` first.");
		}

		const expiresAt = new Date(Date.now() + durationMs);
		await createSoftban({ guildId: guild.id, userId: user.id, moderatorId: moderator.id, reason, expiresAt });

		const ends = discordTime(expiresAt, "R");
		const note = dmEmbed({
			action: `temporarily banned from ${escapeMarkdown(guild.name)}`,
			emoji: theme.emoji.moderation,
			guild,
			moderator: { username: moderator.name },
			reason,
			extra: [{ name: "Ends", value: `${ends}, and you can join again after that.` }],
		});
		let notified: boolean;
		try {
			notified = await removeWithNote(member, note, async () => {
				if (standing === null) await giveBan(guild, user.id, softbanReason(moderator.name, durationMs, reason));
			});
		} catch (error) {
			// The ban may stand, and then this record is all that ends it.
			if (error instanceof NoAnswer)
				throw new UserFacingError(`${error.message} If it did, the ban still ends ${ends}.`);
			await deactivateSoftban(guild.id, user.id);
			throw error;
		}

		return {
			notified,
			expiresAt,
			...(await numbered(guild, { action: "softban", user, moderator, reason, durationMs })),
		};
	});
}

/** A lookup by id is the only way to name somebody who is gone, and the ban holds who it was on. */
async function liftBan(
	guild: Guild,
	userId: string,
	moderator: Moderator,
	reason: string,
): Promise<{ user: User; caseNumber: number | null }> {
	return banInOrder(guild.id, userId, async () => {
		const ban = await banOn(guild, userId);
		if (ban === null) throw new UserFacingError(NOT_BANNED);

		const lifting = guild.bans.remove(userId, auditReason(`${moderator.name}: ${reason}`));
		await unlessBeaten(confirmed(lifting, async () => (await banOn(guild, userId)) === null));
		await deactivateSoftban(guild.id, userId);

		const { user } = ban;
		return { user, ...(await numbered(guild, { action: "unban", user, moderator, reason })) };
	});
}

export async function unbanUser(guild: Guild, userId: string, moderator: Moderator, reason: string): Promise<User> {
	return (await liftBan(guild, userId, moderator, reason)).user;
}

/** Lifts a ban and says so, for `/unban` and the log post's button. */
export async function unbanAndSay(
	guild: Guild,
	userId: string,
	moderator: User,
	reason: string,
): Promise<EmbedBuilder> {
	const { user, caseNumber } = await liftBan(guild, userId, moderatorOf(moderator), reason);
	return actionEmbed({
		action: "User unbanned",
		emoji: theme.emoji.success,
		target: user,
		moderator,
		reason,
		caseNumber,
	});
}

export async function timeoutMember(
	guild: Guild,
	member: GuildMember,
	moderator: Moderator,
	durationMs: number,
	reason: string,
): Promise<Sanctioned & { endsAt: Date }> {
	if (durationMs <= 0) throw new UserFacingError("That duration is not valid. Try something like `10m`, `2h` or `3d`.");
	if (durationMs > MAX_TIMEOUT_MS) throw new UserFacingError("Discord only allows timeouts of up to 28 days.");
	if (!member.moderatable) throw new UserFacingError(strings.moderation.notModeratable);

	const endsAt = new Date(Date.now() + durationMs);
	await unlessBeaten(member.timeout(durationMs, auditReason(`${moderator.name}: ${reason}`)));
	const sent = await notifyTarget(
		member.user,
		dmEmbed({
			action: `timed out in ${escapeMarkdown(guild.name)}`,
			emoji: theme.emoji.moderation,
			guild,
			moderator: { username: moderator.name },
			reason,
			extra: lengthFields(durationMs, endsAt),
		}),
	);
	const given = { action: "timeout", user: member.user, moderator, reason, durationMs } as const;
	return { notified: sent !== null, endsAt, ...(await numbered(guild, given)) };
}

/** Times a member out and says so, for `/mute` and the Time out action. */
export async function timeoutAndSay(
	member: GuildMember,
	moderator: User,
	typed: string,
	reason: string,
): Promise<EmbedBuilder> {
	const durationMs = parseDuration(typed) ?? 0;
	const { notified, endsAt, caseNumber } = await timeoutMember(
		member.guild,
		member,
		moderatorOf(moderator),
		durationMs,
		reason,
	);
	return actionEmbed({
		action: "Member timed out",
		emoji: theme.emoji.moderation,
		target: member.user,
		moderator,
		reason,
		caseNumber,
		notified,
		extra: lengthFields(durationMs, endsAt),
	});
}

export async function removeTimeout(
	guild: Guild,
	member: GuildMember,
	moderator: Moderator,
	reason: string,
): Promise<Sanctioned> {
	// Discord leaves a timeout that has run out in the past rather than clearing it.
	if ((member.communicationDisabledUntilTimestamp ?? 0) <= Date.now()) {
		throw new UserFacingError("That member is not currently timed out.");
	}
	if (!member.moderatable) throw new UserFacingError(strings.moderation.notModeratable);

	await unlessBeaten(member.timeout(null, auditReason(`${moderator.name}: ${reason}`)));
	const sent = await notifyTarget(
		member.user,
		dmEmbed({
			headline: `Your timeout in ${escapeMarkdown(guild.name)} was lifted`,
			emoji: theme.emoji.success,
			guild,
			moderator: { username: moderator.name },
			reason,
		}),
	);
	const lifted = { action: "untimeout", user: member.user, moderator, reason } as const;
	return { notified: sent !== null, ...(await numbered(guild, lifted)) };
}

/** A ban Discord will not lift keeps its record, so its end still comes. */
export async function revokeSoftban(
	guild: Guild,
	userId: string,
	by: Moderator,
	reason = "Softban lifted early",
): Promise<boolean> {
	if ((await getActiveSoftban(guild.id, userId)) === null) return false;

	if ((await banOn(guild, userId)) === null) return deactivateSoftban(guild.id, userId);
	await unbanUser(guild, userId, by, reason);
	return true;
}
