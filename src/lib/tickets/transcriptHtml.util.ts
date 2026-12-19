import { escapeHtml } from "@lib/site/linkPreview.util";
import { embeddedData } from "@lib/tickets/transcript.util";
import {
	markdownPreview,
	type MarkdownNode,
	parseDiscordMarkdown,
	safeHref,
	type TicketTranscript,
	type TranscriptEmbed,
	type TranscriptMessage,
} from "@testify/shared";

/**
 * A transcript as a page a browser opens from the file: everything written escaped, no script, links only to web
 * addresses, pictures only from Discord's own hosts, and light or dark as the reader's system is.
 */

/** Messages from one person this close together are drawn under one name, as Discord draws them. */
const GROUP_WITHIN_MS = 7 * 60 * 1000;

const DISCORD_IMAGE_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

/** Nothing runs, nothing is fetched but Discord's pictures, and nothing can be framed or posted anywhere. */
const POLICY =
	"default-src 'none'; img-src https://cdn.discordapp.com https://media.discordapp.net; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

function discordImage(url: string | null): string | null {
	const href = url === null ? null : safeHref(url);
	if (href === null) return null;
	return new URL(href).protocol === "https:" && DISCORD_IMAGE_HOSTS.has(new URL(href).hostname) ? href : null;
}

const hex = (color: number): string => `#${color.toString(16).padStart(6, "0")}`;

const WHEN = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const TIME = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "UTC" });

const when = (iso: string): string => `${WHEN.format(new Date(iso))} UTC`;

function stamp(seconds: number, style: string): string {
	const date = new Date(seconds * 1000);
	if (Number.isNaN(date.getTime())) return "";
	if (style === "t" || style === "T") return `${TIME.format(date)} UTC`;
	if (style === "d" || style === "D") return DAY.format(date);
	return `${WHEN.format(date)} UTC`;
}

function fileSize(bytes: number): string {
	if (bytes < 1_000) return `${String(bytes)} bytes`;
	if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(1)} kB`;
	return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function markdown(nodes: MarkdownNode[], data: TicketTranscript): string {
	return nodes.map((node) => markdownNode(node, data)).join("");
}

function markdownNode(node: MarkdownNode, data: TicketTranscript): string {
	switch (node.type) {
		case "text":
			return escapeHtml(node.text);
		case "break":
			return "<br>";
		case "strong":
			return `<strong>${markdown(node.children, data)}</strong>`;
		case "em":
			return `<em>${markdown(node.children, data)}</em>`;
		case "underline":
			return `<u>${markdown(node.children, data)}</u>`;
		case "strike":
			return `<s>${markdown(node.children, data)}</s>`;
		case "spoiler":
			return `<span class="spoiler" tabindex="0">${markdown(node.children, data)}</span>`;
		case "code":
			return `<code>${escapeHtml(node.text)}</code>`;
		case "codeBlock":
			return `<pre><code>${escapeHtml(node.text)}</code></pre>`;
		case "quote":
			return `<blockquote>${markdown(node.children, data)}</blockquote>`;
		case "heading":
			return `<span class="heading h${String(node.level)}">${markdown(node.children, data)}</span>`;
		case "subtext":
			return `<small>${markdown(node.children, data)}</small>`;
		case "link": {
			const href = safeHref(node.href);
			const label = markdown(node.children, data);
			return href === null
				? label
				: `<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow" target="_blank">${label}</a>`;
		}
		case "user":
			return `<span class="mention">@${escapeHtml(data.people[node.id]?.name ?? "unknown-user")}</span>`;
		case "role": {
			const role = data.roles[node.id];
			const colour = role !== undefined && role.color !== 0 ? ` style="color: ${hex(role.color)}"` : "";
			return `<span class="mention"${colour}>@${escapeHtml(role?.name ?? "deleted-role")}</span>`;
		}
		case "channel":
			return `<span class="mention">#${escapeHtml(data.channels[node.id] ?? "unknown-channel")}</span>`;
		case "emoji": {
			const name = `:${escapeHtml(node.name)}:`;
			const source = `https://cdn.discordapp.com/emojis/${node.id}.${node.animated ? "gif" : "webp"}?size=48`;
			return `<img class="emoji" src="${source}" alt="${name}" title="${name}">`;
		}
		case "timestamp":
			return `<time>${escapeHtml(stamp(node.at, node.style))}</time>`;
	}
}

function embed(item: TranscriptEmbed, data: TicketTranscript): string {
	const title = item.title === null ? "" : escapeHtml(item.title);
	const link = item.url === null ? null : safeHref(item.url);
	const image = discordImage(item.image);
	const parts = [
		item.author === null ? "" : `<div class="embed-author">${escapeHtml(item.author)}</div>`,
		title === ""
			? ""
			: `<div class="embed-title">${link === null ? title : `<a href="${escapeHtml(link)}" rel="noopener noreferrer nofollow" target="_blank">${title}</a>`}</div>`,
		item.description === null
			? ""
			: `<div class="embed-text">${markdown(parseDiscordMarkdown(item.description), data)}</div>`,
		item.fields.length === 0
			? ""
			: `<div class="embed-fields">${item.fields
					.map(
						(field) =>
							`<div class="embed-field${field.inline ? " inline" : ""}"><div class="embed-field-name">${markdown(parseDiscordMarkdown(field.name), data)}</div><div>${markdown(parseDiscordMarkdown(field.value), data)}</div></div>`,
					)
					.join("")}</div>`,
		image === null ? "" : `<img class="embed-image" src="${escapeHtml(image)}" alt="">`,
		item.footer === null ? "" : `<div class="embed-footer">${escapeHtml(item.footer)}</div>`,
	];
	const colour = item.color === null ? "" : ` style="border-color: ${hex(item.color)}"`;
	return `<div class="embed"${colour}>${parts.join("")}</div>`;
}

function body(message: TranscriptMessage, data: TicketTranscript): string {
	const edited =
		message.editedAt === null
			? ""
			: ` <span class="muted" title="${escapeHtml(when(message.editedAt))}">(edited)</span>`;
	const content =
		message.content === ""
			? ""
			: `<div class="text">${markdown(parseDiscordMarkdown(message.content), data)}${edited}</div>`;
	const files = message.attachments
		.map((file) => {
			const href = safeHref(file.url);
			const name = escapeHtml(file.name);
			const label =
				href === null
					? name
					: `<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow" target="_blank">${name}</a>`;
			return `<div class="file">📎 ${label} <span class="muted">${fileSize(file.size)}</span></div>`;
		})
		.join("");
	const stickers = message.stickers.map((name) => `<div class="file">🏷️ ${escapeHtml(name)}</div>`).join("");
	const embeds = message.embeds.map((item) => embed(item, data)).join("");
	return `<div class="message" id="m${message.id}">${content}${files}${stickers}${embeds}</div>`;
}

function reply(message: TranscriptMessage, data: TicketTranscript): string {
	if (message.replyTo === null) return "";
	const original = data.messages.find((other) => other.id === message.replyTo);
	if (original === undefined) return `<div class="reply muted">↪ a message no longer in this transcript</div>`;
	const name = escapeHtml(data.people[original.authorId]?.name ?? "unknown-user");
	const preview = escapeHtml(markdownPreview(original.content, data).slice(0, 100));
	return `<a class="reply muted" href="#m${original.id}">↪ <strong>${name}</strong> ${preview}</a>`;
}

function groups(data: TicketTranscript): string {
	const out: string[] = [];
	let previous: TranscriptMessage | null = null;

	for (const message of data.messages) {
		const startsGroup =
			previous?.authorId !== message.authorId ||
			message.replyTo !== null ||
			Date.parse(message.createdAt) - Date.parse(previous.createdAt) > GROUP_WITHIN_MS;

		if (startsGroup) {
			if (previous !== null) out.push("</div></section>");
			const person = data.people[message.authorId];
			const avatar = discordImage(person?.avatar ?? null);
			out.push(
				`<section class="group">${avatar === null ? '<span class="avatar"></span>' : `<img class="avatar" src="${escapeHtml(avatar)}" alt="">`}<div class="messages">`,
				reply(message, data),
				`<div class="author"><strong>${escapeHtml(person?.name ?? "unknown-user")}</strong>${person?.bot === true ? ' <span class="tag">BOT</span>' : ""} <span class="muted">${escapeHtml(when(message.createdAt))}</span></div>`,
			);
		}
		out.push(body(message, data));
		previous = message;
	}
	if (previous !== null) out.push("</div></section>");
	return out.join("");
}

const STYLE = `
/* The dashboard's own palette (dashboard/src/index.css), so a transcript reads as the same product in either theme. */
:root { color-scheme: light dark; --bg: #f2f3f6; --panel: #ffffff; --text: #1b1e24; --muted: #565d6b; --border: #d9dde4;
  --accent: #7a2260; --fill: #8a2a6b; --mention: #f6e9f2; --code: #e7e9ee; }
@media (prefers-color-scheme: dark) { :root { --bg: #1f2125; --panel: #282b30; --text: #eceef1; --muted: #a2a7b0;
  --border: #383c43; --accent: #e08ac4; --fill: #bf3a94; --mention: #3a2433; --code: #33363c; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
header { padding: 24px 20px; border-bottom: 1px solid var(--border); background: var(--panel); }
header h1 { margin: 0 0 4px; font-size: 20px; }
header dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 12px 0 0; font-size: 14px; }
header dt { color: var(--muted); }
header dd { margin: 0; }
main { max-width: 900px; padding: 8px 20px 40px; }
.note { margin: 16px 0; padding: 10px 12px; border: 1px solid var(--border); border-radius: 0.625rem; background: var(--panel); color: var(--muted); font-size: 14px; }
.group { display: flex; gap: 14px; padding: 10px 0; }
.avatar { flex: none; width: 40px; height: 40px; border-radius: 50%; background: var(--panel); }
.messages { min-width: 0; flex: 1; }
.author { margin-bottom: 2px; }
.tag { padding: 0 4px; border-radius: 0.375rem; background: var(--fill); color: #ffffff; font-size: 10px; font-weight: 700; vertical-align: 1px; }
.muted { color: var(--muted); font-size: 12px; }
.message { margin: 2px 0; overflow-wrap: anywhere; }
.text { white-space: normal; }
.reply { display: block; margin-bottom: 2px; text-decoration: none; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
a { color: var(--accent); }
code { padding: 1px 4px; border-radius: 0.375rem; background: var(--code); font: 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
pre { margin: 6px 0; padding: 8px 10px; border-radius: 0.5rem; background: var(--code); overflow-x: auto; }
pre code { padding: 0; background: none; white-space: pre; }
blockquote { margin: 4px 0; padding-left: 10px; border-left: 4px solid var(--border); }
.heading { display: block; margin: 6px 0 2px; font-weight: 700; }
.h1 { font-size: 22px; } .h2 { font-size: 19px; } .h3 { font-size: 16px; }
small { display: block; color: var(--muted); font-size: 12px; }
.mention { padding: 0 2px; border-radius: 0.375rem; background: var(--mention); color: var(--accent); font-weight: 500; }
.spoiler { border-radius: 0.375rem; background: var(--muted); color: transparent; }
.spoiler:hover, .spoiler:focus { background: var(--code); color: inherit; }
.emoji { width: 22px; height: 22px; vertical-align: -5px; }
.file { margin: 4px 0; font-size: 14px; }
.embed { max-width: 520px; margin: 6px 0; padding: 8px 12px; border-left: 4px solid var(--border); border-radius: 0.5rem; background: var(--panel); }
.embed-author, .embed-footer { color: var(--muted); font-size: 12px; }
.embed-title { font-weight: 700; margin: 2px 0; }
.embed-text { font-size: 14px; }
.embed-fields { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 6px; }
.embed-field { flex: 1 1 100%; font-size: 14px; }
.embed-field.inline { flex: 1 1 150px; }
.embed-field-name { font-weight: 600; }
.embed-image { display: block; max-width: 100%; max-height: 300px; margin-top: 8px; border-radius: 0.5rem; }
`;

/** The page a staff member opens from the transcript channel, carrying the same data the dashboard reads. */
export function transcriptHtml(data: TicketTranscript): string {
	const name = (id: string | null): string =>
		id === null ? "Nobody" : escapeHtml(data.people[id]?.name ?? "unknown-user");
	const rows: [string, string][] = [
		["Opened by", name(data.ownerId)],
		["Claimed by", name(data.claimedById)],
		["Closed by", name(data.closedById)],
		["Opened", escapeHtml(when(data.openedAt))],
		["Closed", escapeHtml(when(data.closedAt))],
		["Messages", String(data.messages.length)],
	];
	const notes = [
		data.earlierLeftOut
			? '<p class="note">This ticket had more messages than a transcript keeps. The earliest are left out.</p>'
			: "",
		data.messages.some((message) => message.attachments.length > 0)
			? '<p class="note">Discord’s links to attached files stop working a while after the ticket’s channel is deleted.</p>'
			: "",
		data.messages.length === 0 ? '<p class="note">Nobody wrote anything in this ticket.</p>' : "",
	];

	return [
		"<!doctype html>",
		'<html lang="en">',
		"<head>",
		'<meta charset="utf-8">',
		`<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		'<meta name="referrer" content="no-referrer">',
		`<title>Ticket ${escapeHtml(data.ticketId)} · ${escapeHtml(data.guildName)}</title>`,
		`<style>${STYLE}</style>`,
		"</head>",
		"<body>",
		`<header><div class="muted">${escapeHtml(data.guildName)} · #${escapeHtml(data.channelName)}</div>`,
		`<h1>Ticket ${escapeHtml(data.ticketId)}</h1>`,
		`<dl>${rows.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join("")}</dl></header>`,
		`<main>${notes.join("")}${groups(data)}</main>`,
		embeddedData(data),
		"</body>",
		"</html>",
	].join("\n");
}
