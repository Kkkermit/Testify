import { escapeMarkdown as djsEscapeMarkdown } from "discord.js";
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { DELETED_USER_ID, DELETED_USER_NAME } from "@testify/shared";

/** Compact duration: "2h 5m 3s". */
export function formatDuration(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "0s";

	const days = Math.floor(ms / DAY_MS);
	const hours = Math.floor((ms % DAY_MS) / HOUR_MS);
	const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
	const seconds = Math.floor((ms % MINUTE_MS) / SECOND_MS);

	const parts: string[] = [];
	if (days > 0) parts.push(`${days}d`);
	if (hours > 0) parts.push(`${hours}h`);
	if (minutes > 0) parts.push(`${minutes}m`);
	if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);
	return parts.join(" ");
}

/** Clock duration: "3:07", "1:02:03" — a position within a track rather than a span of time. */
export function formatClock(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "0:00";

	const total = Math.floor(ms / SECOND_MS);
	const hours = Math.floor(total / (HOUR_MS / SECOND_MS));
	const minutes = Math.floor((total % (HOUR_MS / SECOND_MS)) / (MINUTE_MS / SECOND_MS));
	const seconds = total % (MINUTE_MS / SECOND_MS);
	const pad = (value: number): string => String(value).padStart(2, "0");

	return hours > 0 ? `${String(hours)}:${pad(minutes)}:${pad(seconds)}` : `${String(minutes)}:${pad(seconds)}`;
}

/** Prose duration: "2 hours, 5 minutes". */
export function formatDurationLong(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "0 seconds";

	const units: [number, string][] = [
		[DAY_MS, "day"],
		[HOUR_MS, "hour"],
		[MINUTE_MS, "minute"],
		[SECOND_MS, "second"],
	];

	const parts: string[] = [];
	let remaining = ms;
	for (const [size, label] of units) {
		const value = Math.floor(remaining / size);
		remaining %= size;
		if (value > 0) parts.push(`${value} ${label}${value === 1 ? "" : "s"}`);
	}
	return parts.length > 0 ? parts.join(", ") : "0 seconds";
}

export function formatUptime(startedAt: number, now: number = Date.now()): string {
	return formatDurationLong(now - startedAt);
}

export function ordinal(n: number): string {
	const abs = Math.abs(Math.trunc(n));
	const lastTwo = abs % 100;
	if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
	switch (abs % 10) {
		case 1:
			return `${n}st`;
		case 2:
			return `${n}nd`;
		case 3:
			return `${n}rd`;
		default:
			return `${n}th`;
	}
}

export function formatNumber(n: number): string {
	return n.toLocaleString("en-US");
}

export function formatBytes(bytes: number): string {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let value = Math.max(0, bytes);
	let unit = 0;
	while (value >= 1_024 && unit < units.length - 1) {
		value /= 1_024;
		unit += 1;
	}
	return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

type TimestampStyle = "t" | "T" | "d" | "D" | "f" | "F" | "R";

/** Discord renders these in each viewer's own locale and timezone, and keeps them live. */
export function discordTime(date: Date | number, style: TimestampStyle = "f"): string {
	const seconds = Math.floor((date instanceof Date ? date.getTime() : date) / 1_000);
	return `<t:${seconds}:${style}>`;
}

export function discordMoment(at: Date | number): string {
	return `${discordTime(at, "f")} (${discordTime(at, "R")})`;
}

/**
 * The username as a link to the profile, then the name they show: a mention nobody is pinged by reads "@unknown-user"
 * wherever the reader's app has not met them. Without a username there is only the mention. A bot's or an old account's
 * name can hold a bracket, so it is not a link.
 */
export function profileLink(userId: string, username: string | null, displayName = username): string {
	if (userId === DELETED_USER_ID) return DELETED_USER_NAME;
	if (username === null) return `<@${userId}>`;
	const handle = `@${escapeMarkdown(username)}`;
	const link = /^[\w.]+$/.test(username) ? `[${handle}](https://discord.com/users/${userId})` : handle;
	return displayName === null || displayName === username ? link : `${inlineCode(displayName)} (${link})`;
}

export function channelUrl(guildId: string, channelId: string, messageId?: string): string {
	return `https://discord.com/channels/${guildId}/${channelId}${messageId === undefined ? "" : `/${messageId}`}`;
}

/** Quotes every line, so a `#` or a list in somebody's text cannot turn into the bot's own heading. */
export function blockquote(text: string): string {
	return text
		.split("\n")
		.map((line) => `> ${line}`)
		.join("\n");
}

/** Cut by code point, so a cut never leaves half an emoji behind; half of one in an audit reason throws. */
export function clip(text: string, max: number): string {
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
}

export function truncate(text: string, max: number): string {
	if (text.length <= max) return text;
	return `${clip(text, Math.max(0, max - 1))}…`;
}

/**
 * discord.js leaves headings and lists alone by default, and a name can be either. Its own link escape marks only the
 * first of two links on a line, so every bracket is escaped here instead: no link can start at an escaped one. It does
 * not know small print at all.
 */
export function escapeMarkdown(text: string): string {
	return djsEscapeMarkdown(text, { heading: true, bulletedList: true, numberedList: true })
		.replaceAll("[", "\\[")
		.replaceAll(/^(\s*)-#/gm, "$1\\-#");
}

/** Discord draws a message's bold and code marks; a page shows words as they come, so it is sent them without. */
export function withoutMarks(message: string): string {
	return message.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
}

const IN_UTC = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });

const MENTION_KINDS = { "@": "user", "@!": "user", "@&": "role", "#": "channel" } as const;

type MentionKind = (typeof MENTION_KINDS)[keyof typeof MENTION_KINDS];

/**
 * What only Discord draws, in words for a page or a record: a mention as `nameOf` says, or as it came when that is null,
 * a time in UTC whatever its style, since "in 5 minutes" is wrong by the time it is read, a command and an emoji.
 */
export function spelledOut(message: string, nameOf: (kind: MentionKind, id: string) => string | null): string {
	return message
		.replace(
			/<(@!?|@&|#)(\d+)>/g,
			(mention, mark: keyof typeof MENTION_KINDS, id: string) => nameOf(MENTION_KINDS[mark], id) ?? mention,
		)
		.replace(/<t:(-?\d{1,11})(?::[a-zA-Z])?>/g, (_, seconds: string) => {
			return `${IN_UTC.format(Number(seconds) * SECOND_MS)} UTC`;
		})
		.replace(/<(\/[^:<>]+):\d+>/g, "$1")
		.replace(/<a?(:\w+:)\d+>/g, "$1");
}

/** Somebody else's words as one line of the bot's own text: flattened, cut and escaped. */
export function oneLine(text: string, max: number): string {
	return escapeMarkdown(truncate(text.replace(/\s+/g, " ").trim(), max));
}

/** Fenced so that a backtick in the text does not end the code early; two together are split when both fences are in it. */
export function inlineCode(text: string): string {
	if (!text.includes("`")) return `\`${text}\``;
	if (!/(?<!`)`(?!`)/.test(text)) return `\` ${text} \``;
	return `\`\` ${text.replaceAll(/(?<!`)``(?!`)/g, "`\u200b`")} \`\``;
}

export function capitalise(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function titleCase(text: string): string {
	return text
		.split(/[\s_-]+/)
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(" ");
}

/** "MANAGE_ROLES" / "ManageRoles" → "manage roles", for permission listings. */
export function humanisePermission(flag: string): string {
	// discord.js still lists the same bit under the name it had before Discord renamed it.
	return (flag === "ManageEmojisAndStickers" ? "ManageGuildExpressions" : flag)
		.replace(/_/g, " ")
		.replace(/([a-z])([A-Z])|([A-Z])([A-Z][a-z])/g, "$1$3 $2$4")
		.toLowerCase()
		.trim();
}

/** Each permission once, though discord.js names one of them twice. */
export function permissionNames(flags: readonly string[]): string[] {
	return [...new Set(flags.map(humanisePermission))];
}

export function progressBar(value: number, total: number, size = 20): string {
	if (total <= 0) return "▬".repeat(size);
	const ratio = Math.min(1, Math.max(0, value / total));
	const position = Math.min(size - 1, Math.floor(ratio * size));
	return `${"▬".repeat(position)}🔘${"▬".repeat(size - position - 1)}`;
}
