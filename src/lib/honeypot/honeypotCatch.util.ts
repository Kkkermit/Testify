import { DiscordAPIError, type Guild, type GuildMember, type Message, RESTJSONErrorCodes } from "discord.js";
import { HOUR_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/resilience";
import { countHoneypotCatch, getHoneypot } from "@database/repositories/honeypotRepository";
import { createSoftban, finishSoftban } from "@database/repositories/moderationRepository";
import { recordAction } from "@lib/bot/shardlens.util";
import { createWayBack } from "@lib/honeypot/honeypotInvite.util";
import { removalNotice } from "@lib/honeypot/honeypotMessages.util";
import { mayPostInTrap, normaliseHoneypot } from "@lib/honeypot/honeypotSettings.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { auditReason } from "@lib/moderation/moderationActions.util";
import { type HoneypotSettings } from "@testify/shared";

/** The watch on a server's trap channel, and the softban of whoever posts in it. */

/** When the softban job lifts a ban this did not, because Discord refused or the bot stopped in between. */
const LIFTED_BY_JOB_AFTER_MS = MINUTE_MS;

/** By server and person, so several messages at once are one softban. */
const beingRemoved = new Set<string>();

const throttle = new ErrorThrottle();

type TrapMessage = Message<true>;

function isInTrap({ channel }: TrapMessage, trapId: string): boolean {
	return channel.id === trapId || (channel.isThread() && channel.parentId === trapId);
}

/** Asked of Discord rather than the cache, which a message sent before somebody was removed puts them back into. */
async function memberNow(guild: Guild, userId: string): Promise<GuildMember | null> {
	return guild.members.fetch({ user: userId, force: true }).catch((error: unknown) => {
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMember) return null;
		throw error;
	});
}

/** Returns true for every message in the trap from somebody it is for, so that no other handler reacts to one. */
export async function watchHoneypot(message: Message, client: TestifyClient): Promise<boolean> {
	if (!message.inGuild() || message.author.bot || message.webhookId !== null || message.system) return false;

	const { guild, author } = message;
	const trap = normaliseHoneypot(await getHoneypot(guild.id));
	if (!trap.enabled || trap.channelId === null || !isInTrap(message, trap.channelId)) return false;

	const about = { guildId: guild.id, userId: author.id };
	const key = `${guild.id}:${author.id}`;
	try {
		const member = message.member ?? (await memberNow(guild, author.id));
		if (member === null) return true;
		if (mayPostInTrap(member, trap.exemptPermission)) return false;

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
		try {
			await softbanPoster(message, trap, trap.channelId, client);
		} finally {
			beingRemoved.delete(key);
		}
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

async function isBanned(guild: Guild, userId: string): Promise<boolean> {
	return guild.bans.fetch({ user: userId, force: true }).then(
		() => true,
		() => false,
	);
}

async function liftBan(client: TestifyClient, guild: Guild, userId: string): Promise<boolean> {
	try {
		await guild.bans.remove(userId, "Honeypot: removed once, and free to come back.");
		return true;
	} catch (error) {
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownBan) return true;
		client.logger.warn(
			{ err: toError(error), guildId: guild.id, userId },
			"[HONEYPOT] Could not lift a ban straight away. The softban job tries again within two minutes.",
		);
		return false;
	}
}

async function softbanPoster(
	message: TrapMessage,
	trap: HoneypotSettings,
	trapId: string,
	client: TestifyClient,
): Promise<void> {
	const { guild, author } = message;
	const member = await memberNow(guild, author.id);
	if (member === null || mayPostInTrap(member, trap.exemptPermission)) return;

	const trapName = guild.channels.cache.get(trapId)?.name ?? "honeypot";
	const invite = await createWayBack(guild, trapId, author.username);
	// The note goes first, because once they are out of the server the bot can no longer reach them.
	const note = await author.send(removalNotice(guild, trapName, invite)).catch(() => null);
	if (note === null) await invite?.delete().catch(() => undefined);

	const by = message.client.user;
	const softban = { guildId: guild.id, userId: author.id, expiresAt: new Date(Date.now() + LIFTED_BY_JOB_AFTER_MS) };
	const undo = async (): Promise<void> => {
		await Promise.allSettled([note?.delete(), invite?.delete(), message.delete(), finishSoftban(softban)]);
	};

	// Lifting a ban a moderator gave in the meantime would undo theirs.
	if (await isBanned(guild, author.id)) return undo();

	const reason = [
		`Posted in #${trapName}, the honeypot.`,
		...(note === null ? ["They could not be messaged, so they have no invite back."] : []),
		...(note !== null && invite === null ? ["No invite could be made, so they were told to ask for one."] : []),
	].join(" ");
	try {
		await createSoftban({ ...softban, moderatorId: by.id, reason });
		await guild.members.ban(author.id, {
			reason: auditReason(reason),
			deleteMessageSeconds: (trap.cleanupHours * HOUR_MS) / SECOND_MS,
		});
	} catch (error) {
		await undo();
		throw error;
	}

	const lifted = await liftBan(client, guild, author.id);
	// Left open when this fails too, and the job closes it.
	if (lifted) await finishSoftban(softban).catch(() => undefined);

	recordAction(client, "honeypot_catch", guild.id);
	await recordCase(guild, {
		action: "softban",
		user: author,
		moderator: { id: by.id, name: by.username },
		reason: lifted ? reason : `${reason} The ban could not be lifted straight away, so it is being tried again.`,
	});
	await countHoneypotCatch(guild.id);
}
