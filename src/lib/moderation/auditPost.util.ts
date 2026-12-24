import { ButtonStyle, type ColorResolvable } from "discord.js";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { button, linkButton, row } from "@lib/discord/components.util";
import {
	container,
	containerMessage,
	divider,
	sectionWithThumbnail,
	text,
	withoutPings,
} from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { blockquote, clip, discordTime, escapeMarkdown, truncate } from "@lib/format/format.util";
import { type AuditAct, type AuditSource } from "@lib/moderation/auditActs.util";
import { AUDIT_POST_ID } from "@lib/moderation/moderation.constants";
import { type AuditEvent } from "@testify/shared";

/** The one way every audit log post is drawn, whatever happened. */

/** The log's colour language: green appeared, red went, amber changed, dark red a moderator acted. */
const TONES = {
	created: theme.colours.success,
	restored: theme.colours.success,
	updated: theme.colours.warning,
	deleted: theme.colours.error,
	left: theme.colours.notice,
	moderated: theme.colours.severe,
	plain: theme.colours.audit,
} satisfies Record<string, ColorResolvable>;

export type AuditTone = keyof typeof TONES;

/** `value` is markdown the bot wrote, with every name in it already escaped. */
export interface AuditLine {
	label: string;
	value: string;
}

/** Somebody the post is about, and so who its buttons act on. */
export interface AuditPerson {
	id: string;
	bot: boolean;
	is: "here" | "gone" | "banned";
}

export interface AuditEntry {
	event: AuditEvent;
	emoji: string;
	title: string;
	tone: AuditTone;
	lines: AuditLine[];
	/** What somebody typed, as they typed it; the post escapes and quotes it, and cuts it to what fits. */
	quotes?: { label: string; text: string }[];
	thumbnail?: { url: string; alt: string };
	/** Shown small at the foot, for copying. */
	ids?: Record<string, string>;
	person?: AuditPerson;
	/** Everybody known to have written the messages it is about, when they were cleared together. */
	writers?: string[];
	/** Null when a reason belongs here and there is none; left out when Discord never gives one. */
	reason?: string | null;
	jump?: { label: string; url: string };
	/** The dashboard screen about it, after `/guilds/<id>`. */
	screen?: string;
	source?: AuditSource;
	/** What else Discord's own audit entry tells, once it has arrived. */
	knowing?: (act: AuditAct) => Partial<Pick<AuditEntry, "emoji" | "title" | "tone" | "lines" | "person" | "reason">>;
}

export interface AuditPostContext {
	at: number;
	act: AuditAct | null;
	/** Where its dashboard screen opens, or null when a link there would not work. */
	screenUrl: string | null;
}

/** Discord counts every character of a message's text together, and refuses the message past this. */
const MOST_TEXT = 4_000;
const SPARE = 100;
const MOST_LINES_BESIDE_QUOTES = 1_800;
const MOST_REASON = 512;
export const NAME_LENGTH = 100;

export function auditPost(entry: AuditEntry, { at, act, screenUrl }: AuditPostContext): ContainerMessage {
	const known: AuditEntry = act === null ? entry : { ...entry, ...entry.knowing?.(act) };
	const { quotes = [], thumbnail } = known;

	const heading = `### ${known.emoji} ${known.title}`;
	const foot = footer(known, at);
	const left = MOST_TEXT - SPARE - heading.length - foot.length;
	const lines = fitLines(withActor(known, act), quotes.length === 0 ? left : MOST_LINES_BESIDE_QUOTES);
	const quoted = fitQuotes(quotes, left - lines.length);
	const body = `${heading}\n${lines}`;

	const parts: ContainerPart[] = [
		thumbnail === undefined ? text(body) : sectionWithThumbnail(body, thumbnail.url, truncate(thumbnail.alt, 200)),
		...quoted.map((quote) => text(quote)),
		divider(),
		text(foot),
		...buttonRows(known, screenUrl),
	];
	return withoutPings(containerMessage(container({ accent: TONES[known.tone], parts })));
}

/** Who and why go second, straight after what it happened to. */
function withActor(entry: AuditEntry, act: AuditAct | null): AuditLine[] {
	const [about, ...rest] = entry.lines;
	const reason = act?.reason ?? entry.reason;

	return [
		...(about === undefined ? [] : [about]),
		...(act === null ? [] : actorLine(act, entry.person?.id)),
		...(reason === undefined
			? []
			: [{ label: "Reason", value: reason === null ? "None given" : safely(reason, MOST_REASON) }]),
		...rest,
	];
}

function actorLine(act: AuditAct, about: string | undefined): AuditLine[] {
	if (act.rule !== null) return [{ label: "Done by", value: `AutoMod, for the rule ${safely(act.rule, NAME_LENGTH)}` }];
	if (act.by === null) return [];
	if (act.by.id === about) return [{ label: "Done by", value: "Themselves" }];

	const name = act.by.name === null ? "" : ` (${safely(act.by.name, NAME_LENGTH)})`;
	return [{ label: "Done by", value: `<@${act.by.id}>${name}` }];
}

/** One line of somebody else's words: cut, unwrapped and escaped. */
export function safely(typed: string, max: number): string {
	return escapeMarkdown(truncate(typed.replace(/\s+/g, " ").trim(), max));
}

function footer(entry: AuditEntry, at: number): string {
	const ids = Object.entries(entry.ids ?? {}).map(([label, id]) => `${label} \`${id}\``);
	return `-# ${[`${discordTime(at, "f")} (${discordTime(at, "R")})`, ...ids].join(" · ")}`;
}

function fitLines(lines: AuditLine[], room: number): string {
	const kept: string[] = [];
	let left = room;

	for (const { label, value } of lines) {
		const line = `**${label}:** ${value}`;
		if (line.length + 1 > left) continue;
		kept.push(line);
		left -= line.length + 1;
	}
	return [...kept, ...(kept.length < lines.length ? ["-# There was more, which does not fit here."] : [])].join("\n");
}

/** The shortest is fitted first, so what it does not use goes to the longer one. */
function fitQuotes(quotes: { label: string; text: string }[], room: number): string[] {
	const fitted = new Map<object, string>();
	let left = room;

	for (const quote of quotes.toSorted((a, b) => a.text.length - b.text.length)) {
		const heading = `**${quote.label}**\n`;
		const shown = heading + quoteWithin(quote.text, Math.floor(left / (quotes.length - fitted.size)) - heading.length);
		fitted.set(quote, shown);
		left -= shown.length;
	}
	return quotes.map((quote) => fitted.get(quote) ?? "");
}

/** Escaping and quoting add characters, more to some text than to other, so it is cut until what comes out fits. */
function quoteWithin(typed: string, room: number): string {
	if (typed.trim() === "") return "> *No text*";

	let kept = typed;
	let shown = blockquote(escapeMarkdown(kept));
	while (shown.length > room) {
		kept = clip(kept, Math.min(kept.length - 1, Math.floor((kept.length * room) / shown.length)));
		shown = blockquote(`${escapeMarkdown(kept.trimEnd())}…`);
	}
	return shown;
}

function buttonRows(entry: AuditEntry, screenUrl: string | null): ContainerPart[] {
	const links = [
		...(entry.jump === undefined ? [] : [linkButton(entry.jump.label, entry.jump.url)]),
		...(screenUrl === null ? [] : [linkButton("Open in the dashboard", screenUrl)]),
	];
	return [
		...(entry.person === undefined ? [] : [row(...personButtons(entry.person))]),
		...(links.length === 0 ? [] : [row(...links)]),
	];
}

function personButtons({ id, bot, is }: AuditPerson): ReturnType<typeof button>[] {
	const press = (action: string, label: string, style = ButtonStyle.Secondary): ReturnType<typeof button> =>
		button({ id: customId(AUDIT_POST_ID, action, id), label, style });

	return [
		press("info", "Member info"),
		press("cases", "Cases"),
		...(is === "here" && !bot ? [press("warn", "Warn"), press("timeout", "Time out", ButtonStyle.Danger)] : []),
		...(is === "banned" ? [press("unban", "Unban", ButtonStyle.Success)] : []),
	];
}
