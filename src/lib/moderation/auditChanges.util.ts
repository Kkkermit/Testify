import {
	AuditLogEvent,
	ChannelType,
	type Guild,
	type GuildChannel,
	GuildDefaultMessageNotifications,
	type GuildEmoji,
	GuildExplicitContentFilter,
	GuildMFALevel,
	GuildVerificationLevel,
	type Invite,
	type NonThreadGuildBasedChannel,
	type PermissionOverwrites,
	PermissionFlagsBits,
	PermissionsBitField,
	type PermissionsString,
	type Role,
	type ThreadChannel,
} from "discord.js";
import { SECOND_MS } from "@config/constants";
import { formatDurationLong, formatNumber, humanisePermission } from "@lib/format/format.util";
import {
	changed,
	channelUrl,
	line,
	listed,
	madeAt,
	moved,
	named,
	personText,
	when,
} from "@lib/moderation/auditParts.util";
import { type AuditEntry, type AuditLine, safely } from "@lib/moderation/auditPost.util";

const CHANNEL_KINDS: Partial<Record<ChannelType, string>> = {
	[ChannelType.GuildText]: "Text channel",
	[ChannelType.GuildAnnouncement]: "Announcement channel",
	[ChannelType.GuildVoice]: "Voice channel",
	[ChannelType.GuildStageVoice]: "Stage channel",
	[ChannelType.GuildForum]: "Forum",
	[ChannelType.GuildMedia]: "Media channel",
	[ChannelType.GuildCategory]: "Category",
	[ChannelType.PublicThread]: "Public thread",
	[ChannelType.PrivateThread]: "Private thread",
	[ChannelType.AnnouncementThread]: "Announcement thread",
};

const TOPIC_LENGTH = 300;
const MOST_OVERWRITES = 8;
const MOST_PERMISSIONS = 10;

/** Discord's own names for what each line reports, which is how its audit entry for the change is told from another. */
const CHANNEL_KEYS = {
	Name: ["name"],
	Kind: ["type"],
	Topic: ["topic"],
	Category: ["parent_id"],
	"Slow mode": ["rate_limit_per_user"],
	"Age-restricted": ["nsfw"],
	"Member limit": ["user_limit"],
	"Sound quality": ["bitrate"],
	Archived: ["archived"],
	Locked: ["locked"],
};

const ROLE_KEYS = {
	Name: ["name"],
	Colour: ["color", "colors"],
	"Shown separately": ["hoist"],
	"Anyone can mention it": ["mentionable"],
	Icon: ["icon_hash", "unicode_emoji"],
	"Can now": ["permissions"],
	"Can no longer": ["permissions"],
};

const SERVER_KEYS = {
	Name: ["name"],
	Description: ["description"],
	"Verification level": ["verification_level"],
	"Images scanned for": ["explicit_content_filter"],
	"Moderators need two-factor sign-in": ["mfa_level"],
	"Notifies for every message": ["default_message_notifications"],
	"Custom invite link": ["vanity_url_code"],
	Owner: ["owner_id"],
	"System messages in": ["system_channel_id"],
	"Rules in": ["rules_channel_id"],
	"Away channel": ["afk_channel_id"],
	Icon: ["icon_hash"],
	Banner: ["banner_hash"],
	"Invite background": ["splash_hash"],
};

function changedKeys(lines: AuditLine[], keys: Record<string, string[]>, name: string): Record<string, unknown> {
	const named = lines.flatMap(({ label }) => keys[label] ?? []);
	return Object.fromEntries(named.map((key) => [key, key === "name" ? name : undefined]));
}

const kindOf = (channel: { type: ChannelType }): string => CHANNEL_KINDS[channel.type] ?? "Channel";

function topicOf(channel: object): string | null {
	return "topic" in channel && typeof channel.topic === "string" ? channel.topic : null;
}

const restricted = (channel: object): boolean => "nsfw" in channel && channel.nsfw === true;

function numberOf(channel: object, key: "userLimit" | "bitrate" | "rateLimitPerUser"): number {
	return key in channel ? Number((channel as Record<typeof key, unknown>)[key] ?? 0) : 0;
}

/** Discord stores no limit as 0. */
function memberLimit(channel: object): number | null {
	const limit = numberOf(channel, "userLimit");
	return limit === 0 ? null : limit;
}

function slowMode(channel: object): string {
	const seconds = numberOf(channel, "rateLimitPerUser");
	return seconds === 0 ? "Off" : formatDurationLong(seconds * SECOND_MS);
}

/** Whether Discord hides it from everybody who has not been let in. */
function isPrivate(channel: GuildChannel | NonThreadGuildBasedChannel): boolean {
	return channel.permissionOverwrites.cache.get(channel.guild.id)?.deny.has(PermissionFlagsBits.ViewChannel) === true;
}

function channelLines(channel: GuildChannel | NonThreadGuildBasedChannel): AuditLine[] {
	const topic = topicOf(channel);
	return [
		...line("Kind", kindOf(channel)),
		...line("Category", channel.parent === null ? null : named(channel.parent.name)),
		...line("Topic", topic === null || topic === "" ? null : safely(topic, TOPIC_LENGTH)),
		...line("Private", isPrivate(channel) ? "Yes" : "No"),
		...line("Age-restricted", restricted(channel) ? "Yes" : null),
	];
}

export function channelCreated(channel: NonThreadGuildBasedChannel): AuditEntry {
	return {
		event: "channelCreate",
		emoji: "💬",
		title: channel.type === ChannelType.GuildCategory ? "Category created" : "Channel created",
		tone: "created",
		lines: [...line("Channel", `<#${channel.id}> (${named(channel.name)})`), ...channelLines(channel)],
		ids: { Channel: channel.id },
		...channelLinks(channel),
		source: { actions: [AuditLogEvent.ChannelCreate], targetId: channel.id },
	};
}

/** Discord has nothing to open for a category. */
function channelLinks(channel: NonThreadGuildBasedChannel): Pick<AuditEntry, "jump" | "screen"> {
	if (channel.type === ChannelType.GuildCategory) return {};
	return {
		jump: { label: "Go to the channel", url: channelUrl(channel.guild.id, channel.id) },
		screen: `/channels/${channel.id}`,
	};
}

export function channelDeleted(channel: GuildChannel): AuditEntry {
	return {
		event: "channelDelete",
		emoji: "💬",
		title: channel.type === ChannelType.GuildCategory ? "Category deleted" : "Channel deleted",
		tone: "deleted",
		lines: [
			...line("Channel", named(channel.name)),
			...channelLines(channel),
			...line("Created", when(madeAt(channel.id))),
		],
		ids: { Channel: channel.id },
		screen: "/changes",
		source: { actions: [AuditLogEvent.ChannelDelete], targetId: channel.id },
	};
}

const OVERWRITES = [
	AuditLogEvent.ChannelOverwriteCreate,
	AuditLogEvent.ChannelOverwriteUpdate,
	AuditLogEvent.ChannelOverwriteDelete,
];

export function channelChange(
	before: NonThreadGuildBasedChannel,
	after: NonThreadGuildBasedChannel,
): AuditEntry | null {
	const kbps = (channel: object): string => `${String(numberOf(channel, "bitrate") / 1_000)} kbps`;
	const settings = changed({
		Name: [before.name, after.name],
		Kind: [kindOf(before), kindOf(after)],
		Topic: [topicOf(before), topicOf(after)],
		Category: [before.parent?.name, after.parent?.name],
		"Slow mode": [slowMode(before), slowMode(after)],
		"Age-restricted": [restricted(before), restricted(after)],
		"Member limit": [memberLimit(before), memberLimit(after)],
		"Sound quality": [kbps(before), kbps(after)],
	});
	const permissions = permissionLines(before, after);
	if (settings.length + permissions.length === 0) return null;

	return {
		event: "channelUpdate",
		emoji: "💬",
		title: settings.length === 0 ? "Channel permissions changed" : "Channel updated",
		tone: "updated",
		lines: [...line("Channel", `<#${after.id}> (${named(after.name)})`), ...settings, ...permissions],
		ids: { Channel: after.id },
		...channelLinks(after),
		source: {
			actions: [
				...(settings.length === 0 ? [] : [AuditLogEvent.ChannelUpdate]),
				...(permissions.length === 0 ? [] : OVERWRITES),
			],
			targetId: after.id,
			changed: { ...changedKeys(settings, CHANNEL_KEYS, after.name), overwrite: overwritten(before, after) },
		},
	};
}

/** One line per role or person whose permissions here changed, saying where each one stands now. */
function permissionLines(before: NonThreadGuildBasedChannel, after: NonThreadGuildBasedChannel): AuditLine[] {
	const old = before.permissionOverwrites.cache;
	const now = after.permissionOverwrites.cache;
	const lines = overwritten(before, after).flatMap((id) => {
		const states = [
			{ label: "✅", names: gained(old.get(id), now.get(id), "allow") },
			{ label: "❌", names: gained(old.get(id), now.get(id), "deny") },
			{ label: "↩️", names: reset(old.get(id), now.get(id)) },
		].filter(({ names }) => names.length > 0);
		if (states.length === 0) return [];

		const who = id === after.guild.id ? "@everyone" : after.guild.roles.cache.has(id) ? `<@&${id}>` : `<@${id}>`;
		return line("Permissions", `${who} ${states.map(({ label, names }) => `${label} ${inWords(names)}`).join(" ")}`);
	});

	const more = lines.length - MOST_OVERWRITES;
	return more > 0
		? [...lines.slice(0, MOST_OVERWRITES), ...line("Permissions", `and for ${String(more)} more`)]
		: lines;
}

type Overwrite = PermissionOverwrites | undefined;

/** Whose permissions in a channel are not what they were. */
function overwritten(before: NonThreadGuildBasedChannel, after: NonThreadGuildBasedChannel): string[] {
	const [old, now] = [before.permissionOverwrites.cache, after.permissionOverwrites.cache];
	const same = (id: string): boolean =>
		old.get(id)?.allow.bitfield === now.get(id)?.allow.bitfield &&
		old.get(id)?.deny.bitfield === now.get(id)?.deny.bitfield;
	return [...new Set([...old.keys(), ...now.keys()])].filter((id) => !same(id));
}

function gained(before: Overwrite, after: Overwrite, side: "allow" | "deny"): PermissionsString[] {
	return (after?.[side].toArray() ?? []).filter((name) => before?.[side].has(name, false) !== true);
}

/** Back to whatever the role or the category says. */
function reset(before: Overwrite, after: Overwrite): PermissionsString[] {
	const set = (overwrite: Overwrite): bigint => (overwrite?.allow.bitfield ?? 0n) | (overwrite?.deny.bitfield ?? 0n);
	return new PermissionsBitField(set(before) & ~set(after)).toArray();
}

function inWords(names: PermissionsString[]): string {
	const more = names.length - MOST_PERMISSIONS;
	return `${names.slice(0, MOST_PERMISSIONS).map(humanisePermission).join(", ")}${more > 0 ? ` and ${String(more)} more` : ""}`;
}

export function threadEntry(thread: ThreadChannel, happened: "created" | "deleted"): AuditEntry {
	const made = happened === "created";
	// Typed as always there, and null for a thread the bot has only been told part of.
	const starter = thread.ownerId as string | null;
	return {
		event: "threadUpdate",
		emoji: "🧵",
		title: `Thread ${happened}`,
		tone: happened,
		lines: [
			...line("Thread", made ? `<#${thread.id}> (${named(thread.name)})` : named(thread.name)),
			...line("In", thread.parentId === null ? null : `<#${thread.parentId}>`),
			...line("Kind", kindOf(thread)),
			...line("Started by", starter === null ? null : `<@${starter}>`),
			...(made ? [] : line("Created", when(madeAt(thread.id)))),
			...(made || thread.totalMessageSent === null
				? []
				: line("Messages sent in it", formatNumber(thread.totalMessageSent))),
		],
		ids: { Thread: thread.id, ...(starter === null ? {} : { User: starter }) },
		...(made ? { jump: { label: "Go to the thread", url: channelUrl(thread.guild.id, thread.id) } } : {}),
		...(made ? {} : { source: { actions: [AuditLogEvent.ThreadDelete], targetId: thread.id } }),
	};
}

export function threadChange(before: ThreadChannel, after: ThreadChannel): AuditEntry | null {
	const changes = changed({
		Name: [before.name, after.name],
		Archived: [before.archived === true, after.archived === true],
		Locked: [before.locked === true, after.locked === true],
		"Slow mode": [slowMode(before), slowMode(after)],
	});
	const [only, another] = changes;
	if (only === undefined) return null;
	const title =
		another === undefined && only.label === "Archived"
			? after.archived === true
				? "Thread archived"
				: "Thread reopened"
			: "Thread updated";

	return {
		event: "threadUpdate",
		emoji: "🧵",
		title,
		tone: "updated",
		lines: [
			...line("Thread", `<#${after.id}> (${named(after.name)})`),
			...line("In", after.parentId === null ? null : `<#${after.parentId}>`),
			...changes,
		],
		ids: { Thread: after.id },
		jump: { label: "Go to the thread", url: channelUrl(after.guild.id, after.id) },
		source: {
			actions: [AuditLogEvent.ThreadUpdate],
			targetId: after.id,
			changed: changedKeys(changes, CHANNEL_KEYS, after.name),
		},
	};
}

function permissionNames(role: Role): string[] {
	return role.permissions.has(PermissionFlagsBits.Administrator)
		? ["Everything, as an administrator"]
		: role.permissions.toArray().map(humanisePermission);
}

/** Discord has no colour as black. */
const colour = (role: Role): string => (role.hexColor === "#000000" ? "None" : role.hexColor);

function roleLines(role: Role): AuditLine[] {
	const names = permissionNames(role);
	return [
		...line("Colour", colour(role)),
		...line("Shown separately", role.hoist ? "Yes" : null),
		...line("Anyone can mention it", role.mentionable ? "Yes" : null),
		...line("Belongs to", role.tags?.botId === undefined ? null : `<@${role.tags.botId}>`),
		...listed("Permissions", names.length === 0 ? ["None of its own"] : names),
	];
}

const roleLook = (role: Role): Pick<AuditEntry, "thumbnail"> => {
	const url = role.iconURL();
	return url === null ? {} : { thumbnail: { url, alt: `The icon of the role ${role.name}` } };
};

export function roleCreated(role: Role): AuditEntry {
	return {
		event: "roleCreate",
		emoji: "🏷️",
		title: "Role created",
		tone: "created",
		lines: [...line("Role", `<@&${role.id}> (${named(role.name)})`), ...roleLines(role)],
		...roleLook(role),
		ids: { Role: role.id },
		screen: `/roles/${role.id}`,
		source: { actions: [AuditLogEvent.RoleCreate], targetId: role.id },
	};
}

export function roleDeleted(role: Role): AuditEntry {
	const holders = role.members.size;
	return {
		event: "roleDelete",
		emoji: "🏷️",
		title: "Role deleted",
		tone: "deleted",
		lines: [
			...line("Role", named(role.name)),
			// Only the members the bot has seen are counted, so it is a floor rather than a total.
			...line("Held by", holders === 0 ? null : `At least ${formatNumber(holders)}`),
			...roleLines(role),
			...line("Created", when(madeAt(role.id))),
		],
		ids: { Role: role.id },
		screen: "/changes",
		source: { actions: [AuditLogEvent.RoleDelete], targetId: role.id },
	};
}

export function roleChange(before: Role, after: Role): AuditEntry | null {
	const names = (role: Role, without: Role): string[] =>
		role.permissions
			.toArray()
			.filter((permission) => !without.permissions.has(permission, false))
			.map(humanisePermission);
	const changes = [
		...changed({
			Name: [before.name, after.name],
			Colour: [colour(before), colour(after)],
			"Shown separately": [before.hoist, after.hoist],
			"Anyone can mention it": [before.mentionable, after.mentionable],
		}),
		...(before.icon === after.icon ? [] : line("Icon", after.icon === null ? "Taken off" : "Changed")),
		...listed("Can now", names(after, before)),
		...listed("Can no longer", names(before, after)),
	];
	if (changes.length === 0) return null;

	return {
		event: "roleUpdate",
		emoji: "🏷️",
		title: "Role updated",
		tone: "updated",
		lines: [
			...line("Role", after.id === after.guild.id ? "@everyone" : `<@&${after.id}> (${named(after.name)})`),
			...changes,
		],
		...roleLook(after),
		ids: { Role: after.id },
		screen: after.id === after.guild.id ? "/changes" : `/roles/${after.id}`,
		source: {
			actions: [AuditLogEvent.RoleUpdate],
			targetId: after.id,
			changed: changedKeys(changes, ROLE_KEYS, after.name),
		},
	};
}

const VERIFICATION: Record<GuildVerificationLevel, string> = {
	[GuildVerificationLevel.None]: "None",
	[GuildVerificationLevel.Low]: "Low, a verified email",
	[GuildVerificationLevel.Medium]: "Medium, an account over 5 minutes old",
	[GuildVerificationLevel.High]: "High, a member for over 10 minutes",
	[GuildVerificationLevel.VeryHigh]: "Highest, a verified phone",
};

const MEDIA_FILTER: Record<GuildExplicitContentFilter, string> = {
	[GuildExplicitContentFilter.Disabled]: "Off",
	[GuildExplicitContentFilter.MembersWithoutRoles]: "Members without roles",
	[GuildExplicitContentFilter.AllMembers]: "Everybody",
};

export function guildChange(before: Guild, after: Guild): AuditEntry | null {
	const channel = (id: string | null): string | null => (id === null ? null : `<#${id}>`);
	const picture = (label: string, was: string | null, is: string | null): AuditLine[] =>
		was === is ? [] : line(label, is === null ? "Taken off" : "Changed");
	const everyMessage = (guild: Guild): boolean =>
		guild.defaultMessageNotifications === GuildDefaultMessageNotifications.AllMessages;

	const changes = [
		...changed({
			Name: [before.name, after.name],
			Description: [before.description, after.description],
			"Verification level": [VERIFICATION[before.verificationLevel], VERIFICATION[after.verificationLevel]],
			"Images scanned for": [MEDIA_FILTER[before.explicitContentFilter], MEDIA_FILTER[after.explicitContentFilter]],
			"Moderators need two-factor sign-in": [
				before.mfaLevel === GuildMFALevel.Elevated,
				after.mfaLevel === GuildMFALevel.Elevated,
			],
			"Notifies for every message": [everyMessage(before), everyMessage(after)],
			"Custom invite link": [before.vanityURLCode, after.vanityURLCode],
			"Boost level": [before.premiumTier, after.premiumTier],
		}),
		...moved("Owner", `<@${before.ownerId}>`, `<@${after.ownerId}>`),
		...moved("System messages in", channel(before.systemChannelId), channel(after.systemChannelId)),
		...moved("Rules in", channel(before.rulesChannelId), channel(after.rulesChannelId)),
		...moved("Away channel", channel(before.afkChannelId), channel(after.afkChannelId)),
		...picture("Icon", before.icon, after.icon),
		...picture("Banner", before.banner, after.banner),
		...picture("Invite background", before.splash, after.splash),
	];
	if (changes.length === 0) return null;

	const icon = after.iconURL();
	return {
		event: "guildUpdate",
		emoji: "⚙️",
		title: "Server updated",
		tone: "updated",
		lines: [...line("Server", safely(after.name, 100)), ...changes],
		...(icon === null ? {} : { thumbnail: { url: icon, alt: "The server's icon" } }),
		screen: "/changes",
		source: {
			actions: [AuditLogEvent.GuildUpdate],
			targetId: after.id,
			changed: changedKeys(changes, SERVER_KEYS, after.name),
		},
	};
}

export function emojiEntry(emoji: GuildEmoji, happened: "created" | "deleted"): AuditEntry {
	const made = happened === "created";
	return {
		event: "emojiUpdate",
		emoji: "😀",
		title: made ? "Emoji added" : "Emoji removed",
		tone: happened,
		lines: [
			...line("Emoji", named(`:${emoji.name}:`)),
			...line("Animated", emoji.animated ? "Yes" : null),
			...(made ? [] : line("Added", when(madeAt(emoji.id)))),
		],
		...emojiLook(emoji),
		source: {
			actions: [made ? AuditLogEvent.EmojiCreate : AuditLogEvent.EmojiDelete],
			targetId: emoji.id,
		},
	};
}

const emojiLook = (emoji: GuildEmoji): Pick<AuditEntry, "thumbnail" | "ids"> => ({
	thumbnail: { url: emoji.imageURL(), alt: `The emoji ${emoji.name}` },
	ids: { Emoji: emoji.id },
});

export function emojiChange(before: GuildEmoji, after: GuildEmoji): AuditEntry | null {
	const changes = changed({ Name: [before.name, after.name] });
	if (changes.length === 0) return null;

	return {
		event: "emojiUpdate",
		emoji: "😀",
		title: "Emoji renamed",
		tone: "updated",
		lines: [...line("Emoji", named(`:${after.name}:`)), ...changes],
		...emojiLook(after),
		source: { actions: [AuditLogEvent.EmojiUpdate], targetId: after.id, changed: { name: after.name } },
	};
}

export function inviteEntry(invite: Invite, happened: "created" | "deleted"): AuditEntry {
	const made = happened === "created";
	const about = [
		...line("Invite", named(invite.code)),
		...line("To", invite.channelId === null ? null : `<#${invite.channelId}>`),
	];
	return {
		event: "inviteUpdate",
		emoji: "🔗",
		title: `Invite ${happened}`,
		tone: happened,
		lines: [
			...about,
			...line("Made by", invite.inviterId === null ? null : inviter(invite)),
			...(made
				? [
						...line("Ends", invite.expiresAt === null ? "Never" : when(invite.expiresAt)),
						...line("Works for", people(invite.maxUses ?? 0)),
						...line("Members it brings", invite.temporary === true ? "Leave again unless given a role" : null),
					]
				: []),
		],
		...(invite.inviterId === null ? {} : { ids: { User: invite.inviterId } }),
		screen: "/invites",
		...(made
			? {}
			: {
					source: { actions: [AuditLogEvent.InviteDelete], inviteCode: invite.code },
					// A deleted invite arrives as its code alone; what it was is only in the audit entry.
					knowing: ({ changes }) => {
						const [maker, uses] = [changes.inviter_id?.old, changes.uses?.old];
						return {
							lines: [
								...about,
								...line("Made by", typeof maker === "string" ? `<@${maker}>` : null),
								...line("Used", typeof uses === "number" ? `${formatNumber(uses)} time${uses === 1 ? "" : "s"}` : null),
							],
						};
					},
				}),
	};
}

const inviter = ({ inviter: user, inviterId }: Invite): string =>
	user === null ? `<@${String(inviterId)}>` : personText(user);

const people = (most: number): string =>
	most === 0 ? "Anybody" : `${formatNumber(most)} ${most === 1 ? "person" : "people"}`;
