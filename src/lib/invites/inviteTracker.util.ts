import { type Guild, type GuildMember, type Invite, PermissionFlagsBits } from "discord.js";
import { SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { getInviteSettings, markLeft, recordJoin, standingOf } from "@database/repositories/inviteRepository";
import { personById, personText } from "@lib/discord/people.util";
import { formatNumber } from "@lib/format/format.util";
import { inOrder } from "@lib/infra/inOrder.util";
import { type InviteSnapshot, newUses } from "@testify/shared";

/** Which invite brought each member, told apart by comparing every invite's use count before and after a join. */

interface SeenInvite extends InviteSnapshot {
	/** Null for one that never ends. */
	endsAt: number | null;
}

interface ServerInvites {
	invites: Map<string, SeenInvite>;
	vanityUses: number | null;
}

/** The last count seen per server; it lives only in memory, so a restart reads it afresh. */
const seen = new Map<string, ServerInvites>();

/** People who join together show up in one look, so the uses left over belong to the joins handled next. */
const crowds = new Map<string, { codes: ReadonlySet<string>; left: number; at: number }>();

const CROWD_GAP_MS = 10 * SECOND_MS;

const throttle = new ErrorThrottle();

export function canReadInvites(guild: Guild): boolean {
	return guild.members.me?.permissions.has(PermissionFlagsBits.ManageGuild) === true;
}

function snapshotOf(invite: Invite): SeenInvite {
	return {
		uses: invite.uses ?? 0,
		inviterId: invite.inviterId ?? null,
		inviterName: invite.inviter?.username ?? null,
		endsAt: invite.expiresTimestamp,
	};
}

/** Null when Discord will not list them, which it refuses without Manage Server. */
async function readInvites(guild: Guild): Promise<ServerInvites | null> {
	if (!canReadInvites(guild)) return null;

	const listed = await guild.invites.fetch({ cache: false }).catch(() => null);
	if (listed === null) return null;

	const vanityUses =
		guild.vanityURLCode === null
			? null
			: await guild.fetchVanityData().then(
					(data) => data.uses,
					() => null,
				);
	return { invites: new Map([...listed].map(([code, invite]) => [code, snapshotOf(invite)])), vanityUses };
}

/** Reads a server's invites so the next join has something to compare against. */
export async function primeInvites(guild: Guild): Promise<void> {
	const current = await readInvites(guild);
	crowds.delete(guild.id);
	if (current === null) seen.delete(guild.id);
	else seen.set(guild.id, current);
}

export function rememberInvite(invite: Invite): void {
	if (invite.guild === null) return;
	seen.get(invite.guild.id)?.invites.set(invite.code, snapshotOf(invite));
}

export function forgetInvite(invite: Invite): void {
	if (invite.guild === null) return;
	seen.get(invite.guild.id)?.invites.delete(invite.code);
}

function usesBetween(guild: Guild, before: ServerInvites, after: ServerInvites): Map<string, number> {
	// One that ran out vanishes just as one that was used up does, and nobody joined with it.
	const running = [...before.invites].filter(([, invite]) => invite.endsAt === null || invite.endsAt > Date.now());
	const uses = newUses(new Map(running), after.invites);
	if (guild.vanityURLCode !== null && before.vanityUses !== null && after.vanityUses !== null) {
		const more = after.vanityUses - before.vanityUses;
		if (more > 0) uses.set(guild.vanityURLCode, more);
	}
	return uses;
}

/** The only code this join can have used, or null when it may have been another; a guess is never made. */
function codeForJoin(guildId: string, uses: ReadonlyMap<string, number>): string | null {
	const now = Date.now();
	const last = crowds.get(guildId);
	const crowd = last !== undefined && now - last.at <= CROWD_GAP_MS ? last : undefined;

	const codes = new Set([...(crowd?.codes ?? []), ...uses.keys()]);
	const left = [...uses.values()].reduce((sum, more) => sum + more, crowd?.left ?? 0) - 1;
	if (left > 0) crowds.set(guildId, { codes, left, at: now });
	else crowds.delete(guildId);

	const [code] = codes;
	return codes.size === 1 ? (code ?? null) : null;
}

export interface InviteUsed {
	code: string;
	vanity: boolean;
	inviterId: string | null;
}

/**
 * Records how a member joined, and posts it to the server's log channel when it has one; never fails the join. Null
 * when nothing is tracked, or it could not tell which invite it was.
 */
export async function trackJoin(client: TestifyClient, member: GuildMember): Promise<InviteUsed | null> {
	const guild = member.guild;
	const settings = await getInviteSettings(guild.id);
	if (settings?.enabled !== true || member.user.bot) return null;

	return inOrder(`invites:${guild.id}`, async () => {
		const before = seen.get(guild.id) ?? null;
		const after = await readInvites(guild);
		if (after !== null) seen.set(guild.id, after);

		const code = before === null || after === null ? null : codeForJoin(guild.id, usesBetween(guild, before, after));
		const vanity = code !== null && code === guild.vanityURLCode;
		const invite = code === null ? null : (after?.invites.get(code) ?? before?.invites.get(code) ?? null);
		// The bot's own invites, such as the honeypot's way back, are nobody's to be credited with.
		const mine = invite !== null && invite.inviterId === client.user?.id;

		await recordJoin({
			guildId: guild.id,
			memberId: member.id,
			memberName: member.user.username,
			inviterId: mine ? null : (invite?.inviterId ?? null),
			inviterName: mine ? null : (invite?.inviterName ?? null),
			code,
			vanity,
			joinedAt: new Date(),
		});

		if (settings.logChannelId !== null) {
			await postJoin(client, guild, settings.logChannelId, member, { code, vanity, mine, invite });
		}
		return code === null ? null : { code, vanity, inviterId: invite?.inviterId ?? null };
	}).catch((error: unknown) => {
		if (reportDatabaseTrouble(client.logger, "INVITES", error)) return null;
		const err = toError(error);
		const repeats = throttle.repeats(`${guild.id}:${err.message}`);
		if (repeats === null) return null;
		client.logger.warn({ err, guildId: guild.id, ...repeats }, "[INVITES] Could not record how a member joined.");
		return null;
	});
}

async function postJoin(
	client: TestifyClient,
	guild: Guild,
	channelId: string,
	member: GuildMember,
	how: { code: string | null; vanity: boolean; mine: boolean; invite: InviteSnapshot | null },
): Promise<void> {
	const channel = await guild.channels.fetch(channelId).catch(() => null);
	if (channel?.isSendable() !== true) {
		client.logger.debug({ guildId: guild.id }, "[INVITES] The invite log channel cannot be posted in.");
		return;
	}

	const inviterId = how.invite?.inviterId ?? null;
	let line = `📨 ${personText(member.user)} joined`;
	if (how.vanity) line += " with the server's own link.";
	else if (how.mine) line += ` with an invite I made, \`${how.code ?? ""}\`.`;
	else if (inviterId === null) line += ", but I could not tell which invite they used.";
	else {
		const { joins, left } = await standingOf(guild.id, inviterId);
		line += ` with the invite \`${how.code ?? ""}\` from ${personById(guild.client, inviterId)}, whose invites have brought ${formatNumber(joins)} (${formatNumber(joins - left)} still here).`;
	}

	await channel.send({ content: line, allowedMentions: { parse: [] } }).catch(() => undefined);
}

export async function trackLeave(member: { guild: Guild; id: string }): Promise<void> {
	const settings = await getInviteSettings(member.guild.id);
	if (settings?.enabled === true) await markLeft(member.guild.id, member.id);
}

export function clearInviteSnapshots(): void {
	seen.clear();
	crowds.clear();
}
