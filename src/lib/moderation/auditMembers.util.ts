import {
	AuditLogEvent,
	type GuildBan,
	type GuildMember,
	type PartialGuildMember,
	type Role,
	type VoiceState,
} from "discord.js";
import { DAY_MS } from "@config/constants";
import { discordTime, formatNumber } from "@lib/format/format.util";
import { type InviteUsed } from "@lib/invites/inviteTracker.util";
import { type AuditAct, type AuditSource } from "@lib/moderation/auditActs.util";
import {
	aboutPerson,
	changed,
	channelUrl,
	line,
	listed,
	madeAt,
	moved,
	personText,
	roughly,
	when,
} from "@lib/moderation/auditParts.util";
import { type AuditEntry, type AuditLine, NAME_LENGTH, safely } from "@lib/moderation/auditPost.util";

/** Younger than this when joining is what a raid or somebody dodging a ban looks like. */
const NEW_ACCOUNT_MS = 7 * DAY_MS;

export function memberJoined(member: GuildMember, count: number, using: InviteUsed | null, now: number): AuditEntry {
	const { user } = member;
	const made = madeAt(member.id);
	const invite =
		using === null
			? null
			: using.vanity
				? `The server's own link, \`${using.code}\``
				: `\`${using.code}\`${using.inviterId === null ? "" : `, made by <@${using.inviterId}>`}`;

	return {
		event: "memberJoin",
		emoji: "📥",
		title: user.bot ? "Bot added" : "Member joined",
		tone: "created",
		lines: [
			...line(user.bot ? "Bot" : "Member", personText(user)),
			...line("Account made", `${when(made)}${now - made < NEW_ACCOUNT_MS ? " · ⚠️ a new account" : ""}`),
			...line("Member number", formatNumber(count)),
			...line("Invite", invite),
		],
		...aboutPerson(user, "here"),
		ids: { User: member.id },
		...(user.bot ? { source: { actions: [AuditLogEvent.BotAdd], targetId: member.id } } : {}),
	};
}

export function memberLeft(member: GuildMember | PartialGuildMember, now: number): AuditEntry {
	const { guild, user } = member;
	const joined = member.joinedTimestamp;
	const roles = rolesOf(member);

	return {
		event: "memberLeave",
		emoji: "📤",
		title: "Member left",
		tone: "left",
		lines: [
			...line(user.bot ? "Bot" : "Member", personText(user)),
			...(joined === null
				? line("Joined", "Unknown, as I had not seen them since I started")
				: line("Joined", `${when(joined)}, so they were here for ${roughly(now - joined)}`)),
			...(member.partial ? [] : listed("Roles they had", roles.length === 0 ? ["None"] : roles)),
			...line("Members now", formatNumber(guild.memberCount)),
		],
		...aboutPerson(user, "gone"),
		ids: { User: member.id },
		source: { actions: [AuditLogEvent.MemberKick, AuditLogEvent.MemberBanAdd], targetId: member.id },
		knowing: (act) =>
			act.action === AuditLogEvent.MemberKick
				? { emoji: "👢", title: "Member kicked", tone: "moderated", reason: null }
				: {
						emoji: "🔨",
						title: "Member removed by a ban",
						tone: "moderated",
						reason: null,
						person: { id: member.id, bot: user.bot === true, is: "banned" },
					},
	};
}

function rolesOf(member: GuildMember | PartialGuildMember): string[] {
	return [...member.roles.cache.values()]
		.filter((role) => role.id !== member.guild.id)
		.sort((a, b) => b.position - a.position)
		.map(mentionRole);
}

const mentionRole = (role: Pick<Role, "id">): string => `<@&${role.id}>`;

export function memberChange(before: GuildMember | PartialGuildMember, after: GuildMember): AuditEntry | null {
	if (before.partial) return unseenMemberChange(after);

	const [was, is] = [timedOutUntil(before), timedOutUntil(after)];
	const given = [...after.roles.cache.values()].filter((role) => !before.roles.cache.has(role.id));
	const taken = [...before.roles.cache.values()].filter((role) => !after.roles.cache.has(role.id));
	const ids = (roles: Role[]): string[] => roles.map(({ id }) => id);
	const kinds: Kind[] = [
		{
			...NICKNAME,
			lines: changed({ Nickname: [before.nickname, after.nickname] }),
			changed: { nick: after.nickname },
		},
		{
			...timeoutKind(is),
			lines: timeoutLines(was, is),
			changed: { communication_disabled_until: undefined },
		},
		{
			...ROLES,
			lines: [...listed("Roles given", given.map(mentionRole)), ...listed("Roles taken", taken.map(mentionRole))],
			changed: { $add: ids(given), $remove: ids(taken) },
		},
		{
			...BOOST,
			lines: changed({ "Boosting the server": [before.premiumSince !== null, after.premiumSince !== null] }),
		},
	];
	return memberUpdated(
		after,
		kinds.filter(({ lines }) => lines.length > 0),
	);
}

/** Discord leaves a timeout that ran out on the member, as a time in the past. */
function timedOutUntil({ communicationDisabledUntilTimestamp: until }: GuildMember): number | null {
	return until !== null && until > Date.now() ? until : null;
}

interface Kind extends Pick<AuditEntry, "emoji" | "title" | "tone"> {
	lines: AuditLine[];
	actions: readonly AuditLogEvent[];
	changed?: AuditSource["changed"];
}

const NICKNAME = {
	emoji: "📝",
	title: "Nickname changed",
	tone: "updated",
	actions: [AuditLogEvent.MemberUpdate],
} as const;

const ROLES = {
	emoji: "🎭",
	title: "Roles changed",
	tone: "updated",
	actions: [AuditLogEvent.MemberRoleUpdate],
} as const;

const BOOST = { emoji: "💎", title: "Boost changed", tone: "updated", actions: [] } as const;

function timeoutKind(until: number | null): Omit<Kind, "lines" | "changed"> {
	return until === null
		? { emoji: "🔈", title: "Timeout lifted", tone: "restored", actions: [AuditLogEvent.MemberUpdate] }
		: {
				emoji: "🔇",
				title: "Member timed out",
				tone: "moderated",
				actions: [AuditLogEvent.MemberUpdate, AuditLogEvent.AutoModerationUserCommunicationDisabled],
			};
}

function timeoutLines(was: number | null, is: number | null): AuditLine[] {
	if (was === is) return [];
	return is === null
		? moved("Timed out until", was === null ? null : discordTime(was, "f"), "Lifted")
		: line("Timed out until", when(is));
}

function memberUpdated(member: GuildMember, kinds: Kind[]): AuditEntry | null {
	if (kinds.length === 0) return null;
	const actions = [...new Set(kinds.flatMap((kind) => kind.actions))];

	return {
		event: "memberUpdate",
		...told(member, kinds),
		...aboutPerson(member.user, "here"),
		ids: { User: member.id },
		...(actions.length === 0 ? {} : { source: { actions, targetId: member.id, changed: changedIn(kinds) } }),
	};
}

const changedIn = (kinds: Kind[]): Record<string, unknown> =>
	Object.assign({}, ...kinds.map((kind) => kind.changed)) as Record<string, unknown>;

/** Named after the one thing that changed, or after the member when several did. */
function told(member: GuildMember, kinds: Kind[]): Pick<AuditEntry, "emoji" | "title" | "tone" | "lines"> {
	const [first] = kinds;
	const { emoji, title, tone } =
		first !== undefined && kinds.length === 1
			? first
			: { emoji: "👤", title: "Member updated", tone: first?.tone ?? "updated" };

	return {
		emoji,
		title,
		tone,
		lines: [...line("Member", personText(member.user)), ...kinds.flatMap(({ lines }) => lines)],
	};
}

/** The bot had not seen them before, so only Discord's own audit entry can say what changed. */
function unseenMemberChange(after: GuildMember): AuditEntry {
	const now = [
		...line("Changed", "Unknown, as I had not seen them since I started"),
		...line("Nickname now", after.nickname === null ? "None" : safely(after.nickname, NAME_LENGTH)),
		...listed("Roles now", rolesOf(after)),
	];
	return {
		event: "memberUpdate",
		emoji: "👤",
		title: "Member updated",
		tone: "updated",
		lines: [...line("Member", personText(after.user)), ...now],
		...aboutPerson(after.user, "here"),
		ids: { User: after.id },
		source: {
			actions: [AuditLogEvent.MemberUpdate, AuditLogEvent.MemberRoleUpdate],
			targetId: after.id,
			// Only an entry that leaves them as they are now, or another change made a moment later would be told twice.
			changed: {
				nick: after.nickname,
				communication_disabled_until: undefined,
				$add: [...after.roles.cache.keys()],
				$remove: [...after.guild.roles.cache.keys()].filter((id) => !after.roles.cache.has(id)),
			},
		},
		knowing: (act) => {
			const kinds = kindsIn(act);
			return kinds.length === 0 ? {} : told(after, kinds);
		},
	};
}

/** The same kinds of change, read from Discord's audit entry. */
function kindsIn({ changes }: AuditAct): Kind[] {
	const roles = (key: string): string[] => {
		const value = changes[key]?.new;
		return Array.isArray(value) ? (value as Pick<Role, "id">[]).map(mentionRole) : [];
	};
	const { nick, communication_disabled_until: timeout } = changes;
	const typed = (value: unknown): string | null => (typeof value === "string" ? value : null);
	const [was, is] = [timeout?.old, timeout?.new].map((at) => (typeof at === "string" ? Date.parse(at) : null));

	const kinds: Kind[] = [
		{ ...NICKNAME, lines: nick === undefined ? [] : changed({ Nickname: [typed(nick.old), typed(nick.new)] }) },
		{ ...timeoutKind(is ?? null), lines: timeoutLines(was ?? null, is ?? null) },
		{ ...ROLES, lines: [...listed("Roles given", roles("$add")), ...listed("Roles taken", roles("$remove"))] },
	];
	return kinds.filter(({ lines }) => lines.length > 0);
}

export function memberBanned({ user, reason }: GuildBan): AuditEntry {
	return {
		event: "banAdd",
		emoji: "🔨",
		title: "Member banned",
		tone: "moderated",
		lines: [...line("Member", personText(user)), ...line("Account made", when(madeAt(user.id)))],
		...(reason === undefined ? {} : { reason }),
		...aboutPerson(user, "banned"),
		screen: "/bans",
		ids: { User: user.id },
		source: { actions: [AuditLogEvent.MemberBanAdd], targetId: user.id },
		knowing: () => ({ reason: null }),
	};
}

export function memberUnbanned({ user }: GuildBan): AuditEntry {
	return {
		event: "banRemove",
		emoji: "🕊️",
		title: "Member unbanned",
		tone: "restored",
		lines: [...line("Member", personText(user)), ...line("Account made", when(madeAt(user.id)))],
		...aboutPerson(user, "gone"),
		screen: "/bans",
		ids: { User: user.id },
		source: { actions: [AuditLogEvent.MemberBanRemove], targetId: user.id },
	};
}

const JOINED_VOICE = { emoji: "🔊", title: "Joined voice", tone: "created" } as const;
const LEFT_VOICE = { emoji: "🔈", title: "Left voice", tone: "left" } as const;
const MOVED_VOICE = { emoji: "🔀", title: "Moved voice channel", tone: "updated" } as const;

export function voiceChange(before: VoiceState, after: VoiceState): AuditEntry | null {
	const user = after.member?.user ?? before.member?.user;
	if (before.channelId === after.channelId || user?.bot === true) return null;
	const [from, to] = [before.channelId, after.channelId];
	const mention = (channelId: string): string => `<#${channelId}>`;
	const company = (after.channel ?? before.channel)?.members.filter(({ id }) => id !== after.id).size ?? 0;
	const seen = from === null ? to : (to ?? from);

	return {
		event: "voiceUpdate",
		...(from === null ? JOINED_VOICE : to === null ? LEFT_VOICE : MOVED_VOICE),
		lines: [
			...line("Member", user === undefined ? `<@${after.id}>` : personText(user)),
			...(from === null || to === null
				? line("Channel", seen === null ? null : mention(seen))
				: moved("Channel", mention(from), mention(to))),
			...line("Others in it now", formatNumber(company)),
		],
		...(user === undefined ? {} : aboutPerson(user, "here")),
		ids: { User: after.id },
		...(seen === null ? {} : { jump: { label: "Go to the channel", url: channelUrl(after.guild.id, seen) } }),
	};
}
