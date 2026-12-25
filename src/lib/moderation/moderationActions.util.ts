import {
	DiscordAPIError,
	type EmbedBuilder,
	type Guild,
	type GuildMember,
	type Message,
	RESTJSONErrorCodes,
	type User,
} from "discord.js";
import { strings } from "@config/strings";
import { theme } from "@config/theme";
import { asMember, type CommandInput, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed } from "@lib/discord/embeds.util";
import { discordTime, escapeMarkdown, formatDurationLong, truncate } from "@lib/format/format.util";
import { type MemberBlock } from "@testify/shared";

/** Discord refuses the whole action when its audit log reason passes 512 characters. */
const AUDIT_REASON_MAX = 512;

export function auditReason(text: string): string {
	return truncate(text, AUDIT_REASON_MAX);
}

/** Null for an answer that means there is nothing there. Any other error is thrown, since a guess bans or frees. */
export async function unlessUnknown<T>(work: Promise<T>, ...codes: number[]): Promise<T | null> {
	return work.catch((error: unknown) => {
		if (error instanceof DiscordAPIError && codes.includes(Number(error.code))) return null;
		throw error;
	});
}

/** Null only when Discord says they are not here: a failed lookup read that way would skip every check on their roles. */
export async function memberIn(guild: Guild, userId: string, force = false): Promise<GuildMember | null> {
	return unlessUnknown(
		guild.members.fetch(force ? { user: userId, force } : userId),
		RESTJSONErrorCodes.UnknownMember,
		RESTJSONErrorCodes.UnknownUser,
		// What a number too large to be an ID is answered with.
		RESTJSONErrorCodes.InvalidFormBodyOrContentType,
	);
}

/** Why this moderator may not act on this target, as a code, or null; every surface asks here. */
export function moderationBlock(moderator: GuildMember, target: GuildMember, botId?: string): MemberBlock | null {
	const guild = target.guild;

	if (target.id === moderator.id) return "you";
	// The id is passed rather than read off `members.me`, which is null when the bot's own member is uncached.
	if (target.id === (botId ?? guild.members.me?.id)) return "bot";
	if (target.id === guild.ownerId) return "owner";

	if (moderator.id !== guild.ownerId && moderator.roles.highest.position <= target.roles.highest.position) {
		return "outranked";
	}

	const me = guild.members.me;
	if (me && me.roles.highest.position <= target.roles.highest.position) return "botOutranked";

	return null;
}

const BLOCK_TEXT: Record<MemberBlock, string> = {
	you: strings.moderation.selfTarget,
	bot: strings.moderation.botTarget,
	owner: "You cannot moderate the server owner.",
	outranked: strings.moderation.hierarchyUser,
	botOutranked: strings.moderation.hierarchyBot,
	notMember: "Only somebody in this server can moderate its members.",
};

export function blockText(block: MemberBlock): string {
	return BLOCK_TEXT[block];
}

export function moderationProblem(moderator: GuildMember, target: GuildMember, botId?: string): string | null {
	const block = moderationBlock(moderator, target, botId);
	return block === null ? null : BLOCK_TEXT[block];
}

export function assertModeratable(ctx: CommandInput, target: GuildMember): void {
	const problem = moderationProblem(asMember(ctx), target, ctx.client.user?.id);
	if (problem !== null) throw new UserFacingError(problem);
}

/** The member a command is about, refusing one who has left or whom this moderator may not act on. */
export async function memberToModerate(ctx: CommandInput, userId: string): Promise<GuildMember> {
	const member = await memberIn(inGuild(ctx), userId);
	if (member === null) throw new UserFacingError(strings.moderation.memberNotFound);

	assertModeratable(ctx, member);
	return member;
}

/** A timeout that has run out stays on the member until Discord next says otherwise, so the time decides. */
export function timedOutUntil(member: GuildMember | null, now = Date.now()): string | null {
	const until = member?.communicationDisabledUntilTimestamp ?? null;
	return until !== null && until > now ? new Date(until).toISOString() : null;
}

/** Null when they take no direct messages. */
export async function notifyTarget(user: User, builder: EmbedBuilder): Promise<Message | null> {
	return user.send({ embeds: [builder] }).catch(() => null);
}

interface Field {
	name: string;
	value: string;
	inline?: boolean;
}

export function lengthFields(durationMs: number, endsAt: Date): Field[] {
	return [
		{ name: "Duration", value: formatDurationLong(durationMs), inline: true },
		{ name: "Ends", value: discordTime(endsAt, "R"), inline: true },
	];
}

/** What a moderator is answered with once something is done. */
export function actionEmbed(options: {
	action: string;
	emoji: string;
	target: User;
	moderator: User;
	reason: string;
	caseNumber: number | null;
	notified?: boolean;
	extra?: Field[];
}): EmbedBuilder {
	return embed({
		category: "moderation",
		title: `${options.emoji} ${options.action}`,
		fields: [
			{ name: "User", value: `${options.target} (\`${options.target.id}\`)`, inline: true },
			{ name: "Moderator", value: `${options.moderator}`, inline: true },
			{ name: "Reason", value: options.reason },
			...(options.extra ?? []),
			...(options.notified === undefined
				? []
				: [{ name: "Notified", value: options.notified ? "Yes" : "No", inline: true }]),
		],
		thumbnail: options.target.displayAvatarURL(),
		...(options.caseNumber === null ? {} : { footer: `Case ${String(options.caseNumber)}` }),
	});
}

/** `action` reads after "You were"; `headline` is a whole title, for news that is not something done to them. */
export function dmEmbed(
	options: ({ action: string } | { headline: string }) & {
		emoji?: string;
		guild: Guild;
		by: string;
		reason: string;
		extra?: Field[];
	},
): EmbedBuilder {
	const { emoji = theme.emoji.moderation, guild, by, reason, extra = [] } = options;
	return embed({
		category: "moderation",
		title: `${emoji} ${"headline" in options ? options.headline : `You were ${options.action}`}`,
		fields: [
			{ name: "Server", value: escapeMarkdown(guild.name), inline: true },
			{ name: "Moderator", value: escapeMarkdown(by), inline: true },
			{ name: "Reason", value: reason },
			...extra,
		],
		footer: guild.name,
	});
}
