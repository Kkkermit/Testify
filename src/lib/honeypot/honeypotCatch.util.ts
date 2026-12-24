import {
	DiscordAPIError,
	type Guild,
	type GuildBan,
	type GuildMember,
	type Message,
	RESTJSONErrorCodes,
	SnowflakeUtil,
} from "discord.js";
import { HOUR_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/resilience";
import { countHoneypotCatch, getHoneypot, type StoredHoneypot } from "@database/repositories/honeypotRepository";
import { createSoftban, finishSoftban } from "@database/repositories/moderationRepository";
import { recordAction } from "@lib/bot/shardlens.util";
import { type Caught, honeypotCaught } from "@lib/honeypot/honeypotAudit.util";
import { createWayBack } from "@lib/honeypot/honeypotInvite.util";
import { removalNotice } from "@lib/honeypot/honeypotMessages.util";
import { otherFeatureIn } from "@lib/honeypot/honeypotOverview.util";
import { mayPostInTrap, normaliseHoneypot } from "@lib/honeypot/honeypotSettings.util";
import { expectCatch, expectWayBack } from "@lib/moderation/auditCatches.util";
import { writeAuditLog } from "@lib/moderation/auditLog.util";
import { banInOrder } from "@lib/moderation/banOrder.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { auditReason } from "@lib/moderation/moderationActions.util";
import { type HoneypotSettings } from "@testify/shared";

/** The watch on a server's trap channel, and the softban of whoever posts in it. */

/** When the softban job lifts a ban this did not, because Discord refused or the bot stopped in between. */
const LIFTED_BY_JOB_AFTER_MS = MINUTE_MS;

/** By server and person, so several messages at once are one softban. */
const beingRemoved = new Set<string>();

const throttle = new ErrorThrottle();

/** How the reason for every ban of the honeypot's own starts, which is what tells one from a moderator's. */
const OUR_BAN = "Caught by the honeypot";

type TrapMessage = Message<true>;

function isInTrap({ channel }: TrapMessage, trapId: string): boolean {
	return channel.id === trapId || (channel.isThread() && channel.parentId === trapId);
}

/** Discord hands over late what was posted while the bot was disconnected, which can be from before the trap was one. */
function isFromBeforeWarning({ createdTimestamp }: TrapMessage, trap: StoredHoneypot | null): boolean {
	const warning = trap?.warningMessageId ?? null;
	return warning !== null && createdTimestamp < SnowflakeUtil.timestampFrom(warning);
}

/** Null for the one answer that means there is nothing there. Any other error is thrown, since guessing removes people. */
async function unlessUnknown<T>(work: Promise<T>, code: number): Promise<T | null> {
	return work.catch((error: unknown) => {
		if (error instanceof DiscordAPIError && error.code === code) return null;
		throw error;
	});
}

/** Asked of Discord rather than the cache, which a message sent before somebody was removed puts them back into. */
async function memberNow(guild: Guild, userId: string): Promise<GuildMember | null> {
	return unlessUnknown(guild.members.fetch({ user: userId, force: true }), RESTJSONErrorCodes.UnknownMember);
}

/** Kept out of the cache, where a `/ban` straight after would find it and say they are already banned. */
async function banOn(guild: Guild, userId: string): Promise<GuildBan | null> {
	return unlessUnknown(guild.bans.fetch({ user: userId, force: true, cache: false }), RESTJSONErrorCodes.UnknownBan);
}

/** Lifts a ban the honeypot gave. One a moderator gave in the meantime is theirs, and stands. */
export async function liftHoneypotBan(guild: Guild, userId: string): Promise<"lifted" | "theirs"> {
	const ban = await banOn(guild, userId);
	if (ban === null) return "lifted";
	if (ban.reason?.startsWith(OUR_BAN) !== true) return "theirs";

	const lifting = guild.bans.remove(userId, "Honeypot: removed once, and free to come back.");
	await unlessUnknown(lifting, RESTJSONErrorCodes.UnknownBan);
	return "lifted";
}

/** Read again, since anything about it can change at any moment. Null when it no longer catches them. */
async function trapStillSet(guild: Guild, trapId: string, member: GuildMember): Promise<HoneypotSettings | null> {
	const trap = normaliseHoneypot(await getHoneypot(guild.id));
	const catches = trap.enabled && trap.channelId === trapId && !mayPostInTrap(member, trap.exemptPermission);
	return catches && (await otherFeatureIn(guild, trapId)) === null ? trap : null;
}

/** Returns true for every message in the trap from somebody it is for, so that no other handler reacts to one. */
export async function watchHoneypot(message: Message, client: TestifyClient): Promise<boolean> {
	if (!message.inGuild() || message.author.bot || message.webhookId !== null || message.system) return false;

	const { guild, author } = message;
	const stored = await getHoneypot(guild.id);
	const trap = normaliseHoneypot(stored);
	if (!trap.enabled || trap.channelId === null || !isInTrap(message, trap.channelId)) return false;
	if (isFromBeforeWarning(message, stored)) return false;

	const about = { guildId: guild.id, userId: author.id };
	const key = `${guild.id}:${author.id}`;
	try {
		const member = message.member ?? (await memberNow(guild, author.id));
		if (member === null) return true;
		if (mayPostInTrap(member, trap.exemptPermission)) return false;
		if ((await otherFeatureIn(guild, trap.channelId)) !== null) return false;

		if (!member.bannable) {
			await message.delete().catch(() => undefined);
			const repeats = throttle.repeats(key);
			if (repeats !== null) {
				client.logger.warn(
					{ ...about, ...repeats },
					"[HONEYPOT] Somebody posted in the trap channel and cannot be removed. The bot needs Ban Members and a role above theirs.",
				);
			}
			return true;
		}

		if (beingRemoved.has(key)) return true;
		beingRemoved.add(key);
		let caught: Caught | null;
		try {
			caught = await softbanPoster(message, trap.channelId, client);
		} finally {
			beingRemoved.delete(key);
		}
		// Once they are let go, since somebody quick can be back and posting again before their case is written.
		if (caught !== null) await recordCatch(message, caught, client);
	} catch (error) {
		if (reportDatabaseTrouble(client.logger, "HONEYPOT", error)) return true;
		const repeats = throttle.repeats(key);
		if (repeats !== null) {
			client.logger.error(
				{ ...about, err: toError(error), ...repeats },
				"[HONEYPOT] Could not remove somebody who posted in the trap channel.",
			);
		}
	}
	return true;
}

async function softbanPoster(message: TrapMessage, trapId: string, client: TestifyClient): Promise<Caught | null> {
	const { guild, author } = message;
	const member = await memberNow(guild, author.id);
	// What they posted before they were last removed is not held against them once they are back.
	if (member === null || (member.joinedTimestamp ?? 0) > message.createdTimestamp) return null;
	if ((await trapStillSet(guild, trapId, member)) === null) return null;

	const trapName = guild.channels.cache.get(trapId)?.name ?? "honeypot";
	const making = createWayBack(guild, trapId, author.username);
	expectWayBack(guild.id, making);
	const invite = await making;
	// The note goes first, because once they are out of the server the bot can no longer reach them.
	const note = await author.send(removalNotice(guild, trapName, invite)).catch(() => null);
	if (note === null) await invite?.delete().catch(() => undefined);
	const takeBack = () => Promise.allSettled([note?.delete(), invite?.delete()]);

	const reason = [
		`${OUR_BAN}: posted in #${trapName}.`,
		...(note === null ? ["They could not be messaged, so they have no invite back."] : []),
		...(note !== null && invite === null ? ["No invite could be made, so they were told to ask for one."] : []),
	].join(" ");
	try {
		const removal = await banInOrder(guild.id, author.id, () => banAndLift(message, trapId, member, reason, client));
		if (removal === null) {
			await takeBack();
			return null;
		}
		return {
			...removal,
			reason: removal.lifted
				? reason
				: `${reason} The ban could not be lifted straight away, so it is being tried again.`,
			noted: note !== null,
			invited: note !== null && invite !== null,
		};
	} catch (error) {
		await Promise.allSettled([takeBack(), message.delete()]);
		throw error;
	}
}

/** Null when the trap no longer catches them, or a moderator's own ban is on them and stands. */
async function banAndLift(
	message: TrapMessage,
	trapId: string,
	member: GuildMember,
	reason: string,
	client: TestifyClient,
): Promise<Pick<Caught, "lifted" | "cleanupHours"> | null> {
	const { guild, author } = message;
	const trap = await trapStillSet(guild, trapId, member);
	if (trap === null || (await banOn(guild, author.id)) !== null) return null;

	const removing = softban(message, trap.cleanupHours, reason, client);
	const wentThrough = removing.then(
		(outcome) => outcome !== "theirs",
		() => false,
	);
	expectCatch(guild.id, author.id, wentThrough);

	const outcome = await removing;
	return outcome === "theirs" ? null : { lifted: outcome === "lifted", cleanupHours: trap.cleanupHours };
}

async function softban(
	message: TrapMessage,
	cleanupHours: number,
	reason: string,
	client: TestifyClient,
): Promise<"lifted" | "banned" | "theirs"> {
	const { guild, author } = message;
	const record = { guildId: guild.id, userId: author.id, expiresAt: new Date(Date.now() + LIFTED_BY_JOB_AFTER_MS) };
	try {
		await createSoftban({ ...record, moderatorId: message.client.user.id, reason });
		await guild.members.ban(author.id, {
			reason: auditReason(reason),
			deleteMessageSeconds: (cleanupHours * HOUR_MS) / SECOND_MS,
		});
	} catch (error) {
		// Without an answer the ban may stand, and the job lifts it if it does.
		if (error instanceof DiscordAPIError) await finishSoftban(record).catch(() => undefined);
		throw error;
	}

	let outcome: "lifted" | "theirs";
	try {
		outcome = await liftHoneypotBan(guild, author.id);
	} catch (error) {
		client.logger.warn(
			{ err: toError(error), guildId: guild.id, userId: author.id },
			"[HONEYPOT] Could not lift a ban straight away. The softban job tries again within two minutes.",
		);
		return "banned";
	}
	// Left open when this fails, and the job closes it.
	await finishSoftban(record).catch(() => undefined);
	return outcome;
}

/** They are out and free to come back by now, so what fails here is only the record of it. */
async function recordCatch(message: TrapMessage, caught: Caught, client: TestifyClient): Promise<void> {
	const { guild, author } = message;
	const by = message.client.user;

	recordAction(client, "honeypot_catch", guild.id);
	await writeAuditLog(client, guild, honeypotCaught(message, caught));
	await recordCase(guild, {
		action: "softban",
		user: author,
		moderator: { id: by.id, name: by.username },
		reason: caught.reason,
	});
	await countHoneypotCatch(guild.id).catch((error: unknown) => {
		if (reportDatabaseTrouble(client.logger, "HONEYPOT", error)) return;
		client.logger.error(
			{ err: toError(error), guildId: guild.id, userId: author.id },
			"[HONEYPOT] Removed somebody who posted in the trap channel, but could not add them to the count.",
		);
	});
}
