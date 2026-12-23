import {
	type APIEmbedField,
	type Guild,
	type GuildEmoji,
	type GuildMember,
	GuildVerificationLevel,
	type Invite,
	type NonThreadGuildBasedChannel,
	type PartialGuildMember,
	type Role,
	type ThreadChannel,
	type VoiceState,
} from "discord.js";
import { SECOND_MS } from "@config/constants";
import { discordTime, escapeMarkdown, formatDurationLong, humanisePermission, truncate } from "@lib/format/format.util";
import { type AuditEntry } from "@lib/moderation/auditLog.util";

/** What the audit log says about a change, or null when nothing it reports has changed. */

type Shown = string | number | boolean | null | undefined;

const MOST_LISTED = 15;

function shown(value: Shown): string {
	if (typeof value === "boolean") return value ? "Yes" : "No";
	return value === null || value === undefined || value === "" ? "None" : escapeMarkdown(truncate(String(value), 200));
}

function changed(rows: Record<string, [before: Shown, after: Shown]>): APIEmbedField[] {
	return Object.entries(rows)
		.filter(([, [before, after]]) => (before ?? "") !== (after ?? ""))
		.map(([name, [before, after]]) => ({ name, value: `${shown(before)} → ${shown(after)}` }));
}

function listed(name: string, items: string[]): APIEmbedField[] {
	if (items.length === 0) return [];
	const more = items.length - MOST_LISTED;
	return [{ name, value: `${items.slice(0, MOST_LISTED).join(", ")}${more > 0 ? ` and ${String(more)} more` : ""}` }];
}

function updated(event: AuditEntry["event"], title: string, about: APIEmbedField, fields: APIEmbedField[]) {
	return fields.length === 0 ? null : { event, title, tone: "updated" as const, fields: [about, ...fields] };
}

function slowMode(channel: object): string {
	const seconds = "rateLimitPerUser" in channel ? Number(channel.rateLimitPerUser ?? 0) : 0;
	return seconds === 0 ? "Off" : formatDurationLong(seconds * SECOND_MS);
}

function permissionsChanged(before: NonThreadGuildBasedChannel, after: NonThreadGuildBasedChannel): string[] {
	const old = before.permissionOverwrites.cache;
	const now = after.permissionOverwrites.cache;

	return [...new Set([...old.keys(), ...now.keys()])]
		.filter((id) => {
			const [was, is] = [old.get(id), now.get(id)];
			return was?.allow.bitfield !== is?.allow.bitfield || was?.deny.bitfield !== is?.deny.bitfield;
		})
		.map((id) => (id === after.guild.id ? "@everyone" : after.guild.roles.cache.has(id) ? `<@&${id}>` : `<@${id}>`));
}

export function channelChange(
	before: NonThreadGuildBasedChannel,
	after: NonThreadGuildBasedChannel,
): AuditEntry | null {
	const topic = (channel: object): Shown =>
		"topic" in channel && typeof channel.topic === "string" ? channel.topic : null;
	const nsfw = (channel: object): boolean => "nsfw" in channel && channel.nsfw === true;
	const limit = (channel: object): number => ("userLimit" in channel ? Number(channel.userLimit) : 0);

	return updated("channelUpdate", "Channel updated", { name: "Channel", value: `${after} (\`${after.name}\`)` }, [
		...changed({
			Name: [before.name, after.name],
			Topic: [topic(before), topic(after)],
			Category: [before.parent?.name, after.parent?.name],
			"Slow mode": [slowMode(before), slowMode(after)],
			"Age-restricted": [nsfw(before), nsfw(after)],
			"Member limit": [limit(before), limit(after)],
		}),
		...listed("Permissions changed for", permissionsChanged(before, after)),
	]);
}

export function threadChange(before: ThreadChannel, after: ThreadChannel): AuditEntry | null {
	return updated(
		"threadUpdate",
		"Thread updated",
		{ name: "Thread", value: `${after} (\`${after.name}\`)` },
		changed({
			Name: [before.name, after.name],
			Archived: [before.archived === true, after.archived === true],
			Locked: [before.locked === true, after.locked === true],
			"Slow mode": [slowMode(before), slowMode(after)],
		}),
	);
}

export function threadEntry(thread: ThreadChannel, happened: "created" | "deleted"): AuditEntry {
	return {
		event: "threadUpdate",
		title: `Thread ${happened}`,
		tone: happened,
		fields: [
			{ name: "Thread", value: happened === "created" ? `${thread} (\`${thread.name}\`)` : `\`${thread.name}\`` },
			{ name: "In", value: thread.parentId === null ? "Unknown" : `<#${thread.parentId}>` },
		],
	};
}

export function roleChange(before: Role, after: Role): AuditEntry | null {
	const gained = after.permissions.toArray().filter((permission) => !before.permissions.has(permission, false));
	const lost = before.permissions.toArray().filter((permission) => !after.permissions.has(permission, false));

	return updated("roleUpdate", "Role updated", { name: "Role", value: `${after} (\`${after.name}\`)` }, [
		...changed({
			Name: [before.name, after.name],
			Colour: [before.hexColor, after.hexColor],
			"Shown separately": [before.hoist, after.hoist],
			"Anyone can mention it": [before.mentionable, after.mentionable],
		}),
		...listed("Can now", gained.map(humanisePermission)),
		...listed("Can no longer", lost.map(humanisePermission)),
	]);
}

export function memberChange(before: GuildMember | PartialGuildMember, after: GuildMember): AuditEntry | null {
	const mentions = (member: GuildMember | PartialGuildMember, without?: GuildMember | PartialGuildMember): string[] =>
		[...member.roles.cache.values()]
			.filter((role) => role.id !== after.guild.id && without?.roles.cache.has(role.id) !== true)
			.map((role) => `${role}`);
	const about = { name: "Member", value: `${after} (\`${after.id}\`)` };

	// The bot had not seen them before, so there is nothing to compare with.
	if (before.partial) {
		return updated("memberUpdate", "Member updated", about, [
			{ name: "Nickname now", value: shown(after.nickname) },
			...listed("Roles now", mentions(after)),
		]);
	}

	const heldUntil = after.communicationDisabledUntil;
	return updated("memberUpdate", "Member updated", about, [
		...changed({ Nickname: [before.nickname, after.nickname] }),
		...(before.communicationDisabledUntilTimestamp === after.communicationDisabledUntilTimestamp
			? []
			: [{ name: "Timed out until", value: heldUntil === null ? "Lifted" : discordTime(heldUntil, "f") }]),
		...listed("Roles given", mentions(after, before)),
		...listed("Roles taken", mentions(before, after)),
	]);
}

export function guildChange(before: Guild, after: Guild): AuditEntry | null {
	return updated("guildUpdate", "Server updated", { name: "Server", value: escapeMarkdown(after.name) }, [
		...changed({
			Name: [before.name, after.name],
			Description: [before.description, after.description],
			"Verification level": [
				GuildVerificationLevel[before.verificationLevel],
				GuildVerificationLevel[after.verificationLevel],
			],
			"Custom invite link": [before.vanityURLCode, after.vanityURLCode],
		}),
		...(before.ownerId === after.ownerId
			? []
			: [{ name: "Owner", value: `<@${before.ownerId}> → <@${after.ownerId}>` }]),
		...(before.icon === after.icon ? [] : [{ name: "Icon", value: after.icon === null ? "Removed" : "Changed" }]),
	]);
}

export function emojiEntry(emoji: GuildEmoji, happened: "created" | "deleted"): AuditEntry {
	return {
		event: "emojiUpdate",
		title: happened === "created" ? "Emoji added" : "Emoji removed",
		tone: happened,
		fields: [{ name: "Emoji", value: `${happened === "created" ? `${emoji} ` : ""}\`:${emoji.name}:\`` }],
	};
}

export function emojiChange(before: GuildEmoji, after: GuildEmoji): AuditEntry | null {
	return updated(
		"emojiUpdate",
		"Emoji renamed",
		{ name: "Emoji", value: `${after}` },
		changed({ Name: [before.name, after.name] }),
	);
}

export function inviteEntry(invite: Invite, happened: "created" | "deleted"): AuditEntry {
	return {
		event: "inviteUpdate",
		title: `Invite ${happened}`,
		tone: happened,
		fields: [
			{ name: "Invite", value: `\`${invite.code}\``, inline: true },
			{ name: "Channel", value: invite.channelId === null ? "Unknown" : `<#${invite.channelId}>`, inline: true },
			...(invite.inviterId === null ? [] : [{ name: "By", value: `<@${invite.inviterId}>`, inline: true }]),
			...(happened === "created"
				? [
						{
							name: "Ends",
							value: invite.expiresAt === null ? "Never" : discordTime(invite.expiresAt, "R"),
							inline: true,
						},
					]
				: []),
		],
	};
}

export function voiceChange(before: VoiceState, after: VoiceState): AuditEntry | null {
	if (before.channelId === after.channelId || after.member?.user.bot === true) return null;

	return {
		event: "voiceUpdate",
		title: before.channelId === null ? "Joined voice" : after.channelId === null ? "Left voice" : "Moved voice channel",
		tone: before.channelId === null ? "created" : after.channelId === null ? "left" : "updated",
		fields: [
			{ name: "Member", value: `<@${after.id}> (\`${after.id}\`)`, inline: true },
			{
				name: "Channel",
				value: [before.channelId, after.channelId].flatMap((id) => (id === null ? [] : [`<#${id}>`])).join(" → "),
				inline: true,
			},
		],
	};
}
