import { setTimeout as wait } from "node:timers/promises";
import { AuditLogEvent, type Guild, type GuildAuditLogsEntry, PermissionFlagsBits } from "discord.js";
import { SECOND_MS } from "@config/constants";
import { type AuditEvent } from "@testify/shared";

/**
 * Who did what, from the entries Discord sends as it writes them to its own audit log. They arrive on their own, a
 * moment before or after the change they are about, so the last few seconds are kept and a log waits briefly for its own.
 */

export interface AuditAct {
	action: AuditLogEvent;
	targetId: string | null;
	by: { id: string; name: string | null } | null;
	reason: string | null;
	/** Where a deleted message was. */
	channelId: string | null;
	/** The AutoMod rule that acted, when it was Discord's AutoMod rather than a person. */
	rule: string | null;
	changes: Record<string, { old?: unknown; new?: unknown }>;
}

/** Which of Discord's own audit entries says who did something; every field given has to match. */
export interface AuditSource {
	actions: readonly AuditLogEvent[];
	/** Null when the bot could not tell who or what it was, which only ever matches nobody. */
	targetId?: string | null;
	channelId?: string;
	inviteCode?: string;
	/**
	 * What changed, by Discord's name for it, and what it became where that tells two people's changes apart: a value, or
	 * ids of which one has to be there. An entry about anything else is somebody else's change to the same thing.
	 */
	changed?: Record<string, unknown>;
}

interface Kept {
	act: AuditAct;
	at: number;
	/** One entry can explain two posts, a ban and the leaving it caused, and never two of the same kind. */
	usedBy: Set<AuditEvent>;
}

interface Deletion {
	authorId: string | null;
	channelId: string | undefined;
	at: number;
}

interface Recent {
	kept: Kept[];
	deletions: Deletion[];
}

/** How far apart Discord may send a change and its audit entry, and so the longest a post is held back. */
export const ACT_WAIT_MS = 1.5 * SECOND_MS;
const KEPT_MS = 5 * SECOND_MS;
const MOST_KEPT = 100;

const servers = new Map<string, Recent>();

/** Settled and replaced as each entry arrives, which is what everything waiting for one looks again on. */
let arrival = Promise.withResolvers<boolean>();

export function clearAuditActs(): void {
	servers.clear();
}

export function canReadAuditLog(guild: Guild): boolean {
	return guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog) === true;
}

function recentOf(guildId: string): Recent {
	const now = Date.now();
	for (const [id, recent] of servers) {
		recent.kept = recent.kept.filter(({ at }) => now - at <= KEPT_MS);
		recent.deletions = recent.deletions.filter(({ at }) => now - at <= KEPT_MS);
		if (recent.kept.length + recent.deletions.length === 0) servers.delete(id);
	}

	const recent = servers.get(guildId) ?? { kept: [], deletions: [] };
	servers.set(guildId, recent);
	return recent;
}

export function rememberAct(guildId: string, entry: GuildAuditLogsEntry): void {
	const recent = recentOf(guildId);
	recent.kept = [...recent.kept, { act: actOf(entry), at: Date.now(), usedBy: new Set<AuditEvent>() }].slice(
		-MOST_KEPT,
	);
	arrival.resolve(true);
	arrival = Promise.withResolvers<boolean>();
}

function actOf(entry: GuildAuditLogsEntry): AuditAct {
	const extra: object = entry.extra ?? {};
	const channel = "channel" in extra ? (extra.channel as { id: string }) : null;
	const rule = "autoModerationRuleName" in extra ? String(extra.autoModerationRuleName) : null;
	// Whose permissions in a channel changed, which Discord gives beside the changes rather than among them.
	const overwrite = "id" in extra ? [{ key: "overwrite", old: undefined, new: [{ id: extra.id }] }] : [];

	return {
		action: entry.action,
		targetId: entry.targetId,
		by: entry.executorId === null ? null : { id: entry.executorId, name: entry.executor?.username ?? null },
		reason: entry.reason,
		channelId: channel?.id ?? null,
		rule,
		changes: Object.fromEntries(
			[...entry.changes, ...overwrite].map((change) => [change.key, { old: change.old, new: change.new }]),
		),
	};
}

function matches(source: AuditSource, act: AuditAct): boolean {
	const code = act.changes.code;
	return (
		source.actions.includes(act.action) &&
		(source.targetId === undefined || source.targetId === act.targetId) &&
		(source.channelId === undefined || source.channelId === act.channelId) &&
		(source.inviteCode === undefined || source.inviteCode === (code?.new ?? code?.old)) &&
		(source.changed === undefined || sameChange(source.changed, act.changes))
	);
}

/** An entry that does not say what changed is taken at its word. */
function sameChange(changed: Record<string, unknown>, changes: AuditAct["changes"]): boolean {
	const said = Object.keys(changes);
	return said.length === 0 || said.some((key) => key in changed && became(changed[key], changes[key]?.new));
}

function became(expected: unknown, is: unknown): boolean {
	if (expected === undefined) return true;
	if (!Array.isArray(expected)) return expected === (is ?? null);
	return Array.isArray(is) && (is as { id: string }[]).some(({ id }) => expected.includes(id));
}

/** The entry that explains a change seen at `at`, or null when there is none or it could be another's. */
export async function actFor(
	guild: Guild,
	event: AuditEvent,
	source: AuditSource,
	at: number,
): Promise<AuditAct | null> {
	if (!canReadAuditLog(guild)) return null;
	if (source.actions.includes(AuditLogEvent.MessageDelete)) return deleterOf(guild.id, source, at);

	const settled = untilSettled(at);
	do {
		const found = (servers.get(guild.id)?.kept ?? []).filter(
			(kept) => Math.abs(kept.at - at) <= ACT_WAIT_MS && !kept.usedBy.has(event) && matches(source, kept.act),
		);
		const [first] = found;
		if (first !== undefined) {
			if (found.some(({ act }) => act.by?.id !== first.act.by?.id)) return null;
			first.usedBy.add(event);
			return first.act;
		}
	} while (await Promise.race([arrival.promise, settled]));

	return null;
}

/** False, once Discord has had long enough to send what it knows. */
const untilSettled = (at: number): Promise<boolean> =>
	wait(Math.max(0, at + ACT_WAIT_MS - Date.now()), false, { ref: false });

/**
 * Discord writes nothing when somebody deletes their own message, and adds a repeat to the entry it already wrote, so an
 * entry names who deleted a message only when it was the one message it could be about.
 */
async function deleterOf(guildId: string, source: AuditSource, at: number): Promise<AuditAct | null> {
	const authorId = source.targetId ?? null;
	recentOf(guildId).deletions.push({ authorId, channelId: source.channelId, at });
	await untilSettled(at);
	if (authorId === null) return null;

	const { kept, deletions } = recentOf(guildId);
	const couldBe = deletions.filter(
		(deletion) =>
			Math.abs(deletion.at - at) <= 2 * ACT_WAIT_MS &&
			deletion.channelId === source.channelId &&
			(deletion.authorId === null || deletion.authorId === authorId),
	);
	const entries = kept.filter((entry) => Math.abs(entry.at - at) <= ACT_WAIT_MS && matches(source, entry.act));

	return couldBe.length === 1 && entries.length === 1 ? (entries[0]?.act ?? null) : null;
}
