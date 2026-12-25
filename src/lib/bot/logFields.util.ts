import { SnowflakeUtil, type User } from "discord.js";
import { scrubSecrets } from "@core/logRing";
import { discordTime, escapeMarkdown, oneLine, truncate } from "@lib/format/format.util";

/** Who and where, written the same way in every log channel post. */

export interface LoggedUser {
	id: string;
	username: string;
	displayName: string;
	avatarUrl: string;
	createdAt: number;
	bot: boolean;
}

export interface LoggedPlace {
	id: string;
	name: string | null;
}

export interface LoggedGuild extends LoggedPlace {
	iconUrl: string | null;
}

/** A copy that outlives the interaction, for a post that goes out a few seconds later. */
export function loggedUser(user: User): LoggedUser {
	return {
		id: user.id,
		username: user.username,
		displayName: user.globalName ?? user.username,
		avatarUrl: user.displayAvatarURL(),
		createdAt: SnowflakeUtil.timestampFrom(user.id),
		bot: user.bot,
	};
}

export function loggedGuild(guild: { id: string; name: string; iconURL(): string | null } | null): LoggedGuild | null {
	return guild === null ? null : { id: guild.id, name: guild.name, iconUrl: guild.iconURL() };
}

/** The embed author line: the name people see, then the account name. */
export function logAuthor(user: LoggedUser): { name: string; iconURL: string } {
	const name = user.displayName === user.username ? `@${user.username}` : `${user.displayName} (@${user.username})`;
	return { name: `${name}${user.bot ? " · bot" : ""}`, iconURL: user.avatarUrl };
}

// A mention renders as a name only where the reader's client knows the user, so the name is written out too.
export function loggedUserText(user: LoggedUser): string {
	return (
		`<@${user.id}>\n**@${escapeMarkdown(user.username)}**\n\`${user.id}\`\n` +
		`-# Account made ${discordTime(user.createdAt, "R")}`
	);
}

export function loggedGuildText(guild: LoggedPlace | null): string {
	return guild === null ? "Direct message" : `**${escapeMarkdown(guild.name ?? "Unknown")}**\n\`${guild.id}\``;
}

export function loggedChannelText(channel: LoggedPlace | null): string {
	if (channel === null) return "Direct message";
	return `${channel.name === null ? "Unknown channel" : `**#${escapeMarkdown(channel.name)}**`}\n\`${channel.id}\``;
}

/** One `name value` line per option, in the order the command declares them. */
export function loggedOptionsText(options: readonly { name: string; value: string | null }[]): string {
	return options
		.map(({ name, value }) => `\`${name}\` ${value === null ? "*not logged*" : oneLine(scrubSecrets(value), 200)}`)
		.join("\n");
}

/** Code or a stack without the secrets in it; a backtick run inside would close the block early. */
export function codeBlock(code: string, max: number): string {
	return `\`\`\`js\n${truncate(scrubSecrets(code).replaceAll("```", "`\u200b``"), max)}\n\`\`\``;
}

/** A place a channel may be of any kind, and some kinds have no name. */
export function loggedChannel(channel: { id: string } | null, fallbackId: string | null): LoggedPlace | null {
	if (channel !== null) {
		const name = "name" in channel && typeof channel.name === "string" ? channel.name : null;
		return { id: channel.id, name };
	}
	return fallbackId === null ? null : { id: fallbackId, name: null };
}

/** Who did something and the server and channel they did it in: the three fields every post about a person opens with. */
export function whoAndWhere(input: {
	user: User;
	guild: Parameters<typeof loggedGuild>[0];
	channel: { id: string } | null;
}): { name: string; value: string; inline: boolean }[] {
	return personFields(
		loggedUser(input.user),
		loggedGuild(input.guild),
		input.guild === null ? null : loggedChannel(input.channel, null),
	);
}

export function personFields(
	user: LoggedUser,
	guild: LoggedPlace | null,
	channel: LoggedPlace | null,
): { name: string; value: string; inline: boolean }[] {
	return [
		{ name: "User", value: loggedUserText(user), inline: true },
		{ name: "Server", value: loggedGuildText(guild), inline: true },
		{ name: "Channel", value: loggedChannelText(channel), inline: true },
	];
}
