import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { escapeHtml } from "@lib/site/linkPreview.util";
import { embeddedData, embeddedPictures } from "@lib/tickets/transcript.util";
import {
	emojiUrl,
	imageKey,
	isOnlyEmoji,
	markdownPreview,
	type MarkdownNode,
	messageText,
	parseDiscordMarkdown,
	safeHref,
	SAVED_IMAGE,
	stickerUrl,
	type TicketTranscript,
	TRANSCRIPT_IMAGE_HOSTS,
	type TranscriptAttachment,
	type TranscriptButton,
	type TranscriptComponent,
	type TranscriptEmbed,
	type TranscriptEmoji,
	type TranscriptImages,
	type TranscriptMessage,
	type UnnamedMentions,
} from "@testify/shared";

/**
 * A transcript as a page drawn the way Discord draws the channel, opened straight from the file: everything written
 * escaped, no script, links only to web addresses, pictures saved in the file or from Discord's hosts.
 */

/** Messages from one person this close together are drawn under one name, as Discord draws them. */
const GROUP_WITHIN_MS = 7 * MINUTE_MS;

const IMAGE_HOSTS = [...TRANSCRIPT_IMAGE_HOSTS].map((host) => `https://${host}`).join(" ");

/** Nothing runs, nothing is fetched but Discord's pictures, and nothing can be framed or posted anywhere. */
const POLICY = `default-src 'none'; img-src data: ${IMAGE_HOSTS}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`;

const hex = (color: number): string => `#${color.toString(16).padStart(6, "0")}`;

/** As Discord's own client writes a mention it cannot name. */
const UNNAMED: UnnamedMentions = { user: "unknown-user", role: "deleted-role", channel: "unknown-channel" };

const UNDESCRIBED = "Picture without a description";

const DATE_AND_TIME = new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "UTC" });
const LONG_DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const TIME = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "UTC" });

const when = (iso: string): string => DATE_AND_TIME.format(new Date(iso));

function stamp(seconds: number, style: string): string {
	const date = new Date(seconds * SECOND_MS);
	if (Number.isNaN(date.getTime())) return "";
	if (style === "t" || style === "T") return TIME.format(date);
	if (style === "d" || style === "D") return LONG_DATE.format(date);
	return DATE_AND_TIME.format(date);
}

function fileSize(bytes: number): string {
	if (bytes < 1_000) return `${String(bytes)} bytes`;
	if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(1)} kB`;
	return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

const external = (href: string, label: string, className = ""): string =>
	`<a${className === "" ? "" : ` class="${className}"`} href="${escapeHtml(href)}" rel="noopener noreferrer nofollow" target="_blank">${label}</a>`;

class Page {
	constructor(
		readonly data: TicketTranscript,
		readonly images: TranscriptImages,
	) {}

	/** A saved picture as a class the stylesheet fills, a Discord-hosted one as an image, or nothing. */
	picture(url: string | null, alt: string, className: string, style = ""): string {
		if (url === null) return "";
		const styled = style === "" ? "" : ` style="${style}"`;
		const key = imageKey(url);
		const saved = this.images[key];
		if (saved !== undefined && SAVED_IMAGE.test(saved)) {
			const named = alt === "" ? 'aria-hidden="true"' : `role="img" aria-label="${escapeHtml(alt)}"`;
			return `<span class="pic p-${key} ${className}" ${named}${styled}></span>`;
		}
		try {
			const parsed = new URL(url);
			if (parsed.protocol !== "https:" || !TRANSCRIPT_IMAGE_HOSTS.has(parsed.hostname)) return "";
			return `<img class="${className}" src="${escapeHtml(parsed.href)}" alt="${escapeHtml(alt)}" loading="lazy"${styled}>`;
		} catch {
			return "";
		}
	}

	person(id: string | null): { name: string; color: number; avatar: string | null; bot: boolean } {
		const person = id === null ? undefined : this.data.people[id];
		return person ?? { name: "Unknown user", color: 0, avatar: null, bot: false };
	}

	name(id: string | null): string {
		const person = this.person(id);
		const colour = person.color === 0 ? "" : ` style="color: ${hex(person.color)}"`;
		return `<span class="name"${colour}>${escapeHtml(person.name)}</span>`;
	}

	avatar(id: string, size: "large" | "small"): string {
		const person = this.person(id);
		return (
			this.picture(person.avatar, "", `avatar ${size}`) ||
			`<span class="avatar ${size} blank">${escapeHtml(person.name.slice(0, 1).toUpperCase())}</span>`
		);
	}

	emoji(emoji: TranscriptEmoji, size: "inline" | "jumbo" | "reaction"): string {
		if (emoji.id === null) return `<span class="emoji-text ${size}">${escapeHtml(emoji.name)}</span>`;
		const label = `:${emoji.name}:`;
		return (
			this.picture(emojiUrl({ id: emoji.id, animated: emoji.animated }), label, `emoji ${size}`) || escapeHtml(label)
		);
	}

	markdown(source: string, jumbo = false): string {
		const nodes = parseDiscordMarkdown(source);
		const big = jumbo && isOnlyEmoji(nodes);
		return nodes.map((node) => this.node(node, big)).join("");
	}

	nodes(nodes: MarkdownNode[], big: boolean): string {
		return nodes.map((node) => this.node(node, big)).join("");
	}

	node(node: MarkdownNode, big: boolean): string {
		switch (node.type) {
			case "text":
				return escapeHtml(node.text);
			case "break":
				return "<br>";
			case "strong":
				return `<strong>${this.nodes(node.children, big)}</strong>`;
			case "em":
				return `<em>${this.nodes(node.children, big)}</em>`;
			case "underline":
				return `<u>${this.nodes(node.children, big)}</u>`;
			case "strike":
				return `<s>${this.nodes(node.children, big)}</s>`;
			case "spoiler":
				return `<label class="spoiler"><input type="checkbox" aria-label="Spoiler, select to show"><span>${this.nodes(node.children, big)}</span></label>`;
			case "code":
				return `<code>${escapeHtml(node.text)}</code>`;
			case "codeBlock":
				return `<pre><code>${escapeHtml(node.text)}</code></pre>`;
			case "quote":
				return `<blockquote>${this.nodes(node.children, big)}</blockquote>`;
			case "heading":
				return `<span class="heading h${String(node.level)}">${this.nodes(node.children, big)}</span>`;
			case "subtext":
				return `<small>${this.nodes(node.children, big)}</small>`;
			case "link": {
				const href = safeHref(node.href);
				const label = this.nodes(node.children, big);
				return href === null ? label : external(href, label);
			}
			case "user":
				return `<span class="mention">@${escapeHtml(this.data.people[node.id]?.name ?? UNNAMED.user)}</span>`;
			case "role": {
				const role = this.data.roles[node.id];
				const colour =
					role !== undefined && role.color !== 0
						? ` style="color: ${hex(role.color)}; background: ${hex(role.color)}1a"`
						: "";
				return `<span class="mention"${colour}>@${escapeHtml(role?.name ?? UNNAMED.role)}</span>`;
			}
			case "channel":
				return `<span class="mention">#${escapeHtml(this.data.channels[node.id] ?? UNNAMED.channel)}</span>`;
			case "everyone":
				return `<span class="mention">@${node.name}</span>`;
			case "emoji":
				return this.emoji({ id: node.id, name: node.name, animated: node.animated }, big ? "jumbo" : "inline");
			case "timestamp":
				return `<time class="stamp">${escapeHtml(stamp(node.at, node.style))}</time>`;
		}
	}

	button(button: TranscriptButton): string {
		const inner = `${button.emoji === null ? "" : this.emoji(button.emoji, "inline")}${button.label === null ? "" : `<span>${escapeHtml(button.label)}</span>`}`;
		const href = button.url === null ? null : safeHref(button.url);
		const state = button.disabled ? " disabled" : "";
		if (href !== null) return external(href, `${inner}<span class="arrow">↗</span>`, `button b-link${state}`);
		return `<span class="button b-${button.style}${state}">${inner}</span>`;
	}

	component(component: TranscriptComponent): string {
		switch (component.type) {
			case "row":
				return `<div class="row">${component.items
					.map((item) =>
						item.type === "button"
							? this.button(item)
							: `<span class="select">${escapeHtml(item.placeholder ?? "Make a selection")}<span class="chevron">⌄</span></span>`,
					)
					.join("")}</div>`;
			case "text":
				return `<div class="v2-text">${this.markdown(component.content)}</div>`;
			case "separator":
				return `<hr class="separator${component.large ? " large" : ""}${component.divider ? "" : " blank"}">`;
			case "section": {
				const accessory =
					component.accessory === null
						? ""
						: component.accessory.type === "button"
							? this.button(component.accessory)
							: this.picture(
									component.accessory.image.url,
									component.accessory.image.description ?? UNDESCRIBED,
									"thumbnail",
								);
				return `<div class="section"><div>${component.texts.map((text) => `<div class="v2-text">${this.markdown(text)}</div>`).join("")}</div>${accessory === "" ? "" : `<div class="accessory">${accessory}</div>`}</div>`;
			}
			case "gallery":
				return `<div class="gallery">${component.items
					.map((item) =>
						this.spoilered(this.picture(item.url, item.description ?? UNDESCRIBED, "gallery-item"), item.spoiler),
					)
					.join("")}</div>`;
			case "file":
				return `<div class="file"><span class="file-icon" aria-hidden="true">📄</span>${escapeHtml(component.name)}</div>`;
			case "container": {
				const accent = component.accent === null ? "" : ` style="border-left-color: ${hex(component.accent)}"`;
				return `<div class="container${component.accent === null ? "" : " accented"}"${accent}>${component.children.map((child) => this.component(child)).join("")}</div>`;
			}
		}
	}

	spoilered(html: string, spoiler: boolean): string {
		if (html === "" || !spoiler) return html;
		return `<label class="spoiler-picture"><input type="checkbox" aria-label="Spoiler, select to show">${html}</label>`;
	}

	attachment(file: TranscriptAttachment): string {
		const href = safeHref(file.url);
		const name = escapeHtml(file.name);
		if (/^image\/(png|jpeg|gif|webp)$/.test(file.contentType ?? "")) {
			const width = Math.min(400, file.width ?? 400);
			const height =
				file.width !== null && file.height !== null && file.width > 0
					? Math.round((width * file.height) / file.width)
					: 300;
			const scale = Math.min(1, 350 / height);
			const picture = this.picture(
				file.url,
				file.description ?? file.name,
				"attachment-picture",
				`width: ${String(Math.round(width * scale))}px; aspect-ratio: ${String(width)} / ${String(height)}`,
			);
			if (picture !== "") return `<div class="attachment">${this.spoilered(picture, file.spoiler)}</div>`;
		}
		const label = href === null ? name : external(href, name);
		return `<div class="file"><span class="file-icon" aria-hidden="true">📄</span><span>${label}<small>${fileSize(file.size)}</small></span></div>`;
	}

	embed(item: TranscriptEmbed): string {
		const link = item.url === null ? null : safeHref(item.url);
		const title = item.title === null ? "" : escapeHtml(item.title);
		const author =
			item.author === null
				? ""
				: `<div class="embed-author">${this.picture(item.author.icon, "", "embed-icon")}${
						item.author.url !== null && safeHref(item.author.url) !== null
							? external(safeHref(item.author.url) ?? "", escapeHtml(item.author.name))
							: escapeHtml(item.author.name)
					}</div>`;
		const fields =
			item.fields.length === 0
				? ""
				: `<div class="embed-fields">${item.fields
						.map(
							(field) =>
								`<div class="embed-field${field.inline ? " inline" : ""}"><div class="embed-field-name">${this.markdown(field.name)}</div><div>${this.markdown(field.value)}</div></div>`,
						)
						.join("")}</div>`;
		const main = [
			author,
			title === "" ? "" : `<div class="embed-title">${link === null ? title : external(link, title)}</div>`,
			item.description === null ? "" : `<div class="embed-text">${this.markdown(item.description)}</div>`,
			fields,
		].join("");
		const thumbnail = item.thumbnail === null ? "" : this.picture(item.thumbnail.url, "", "embed-thumbnail");
		const image =
			item.image === null
				? ""
				: this.picture(
						item.image.url,
						UNDESCRIBED,
						"embed-image",
						item.image.width !== null && item.image.height !== null && item.image.width > 0 && item.image.height > 0
							? `aspect-ratio: ${String(item.image.width)} / ${String(item.image.height)}`
							: "",
					);
		const footerBits = [item.footer?.text ?? null, item.timestamp === null ? null : when(item.timestamp)].filter(
			(bit): bit is string => bit !== null && bit !== "",
		);
		const footer =
			footerBits.length === 0
				? ""
				: `<div class="embed-footer">${this.picture(item.footer?.icon ?? null, "", "embed-icon")}${footerBits.map(escapeHtml).join(" • ")}</div>`;
		const colour = item.color === null ? "" : ` style="border-left-color: ${hex(item.color)}"`;
		return `<div class="embed"${colour}><div class="embed-grid"><div class="embed-main">${main}</div>${thumbnail}</div>${image}${footer}</div>`;
	}

	body(message: TranscriptMessage): string {
		const edited =
			message.editedAt === null
				? ""
				: ` <span class="edited" title="${escapeHtml(when(message.editedAt))}">(edited)</span>`;
		const content =
			message.content === "" ? "" : `<div class="text">${this.markdown(message.content, true)}${edited}</div>`;
		const files = message.attachments.map((file) => this.attachment(file)).join("");
		const stickers = message.stickers
			.map(
				(sticker) =>
					this.picture(stickerUrl(sticker), sticker.name, "sticker") ||
					`<div class="file"><span class="file-icon" aria-hidden="true">🏷️</span>${escapeHtml(sticker.name)}</div>`,
			)
			.join("");
		const embeds = message.embeds.map((item) => this.embed(item)).join("");
		const components = message.components.map((component) => this.component(component)).join("");
		const reactions =
			message.reactions.length === 0
				? ""
				: `<div class="reactions">${message.reactions
						.map(
							(reaction) =>
								`<span class="reaction">${this.emoji(reaction.emoji, "reaction")}<span>${String(reaction.count)}</span></span>`,
						)
						.join("")}</div>`;
		return `${content}${files}${stickers}${embeds}${components}${reactions}`;
	}

	/** The line above a message that answers another, or that a slash command made. */
	context(message: TranscriptMessage): string {
		if (message.command !== null) {
			const command =
				message.command.name === "" ? "a command" : `<span class="command">/${escapeHtml(message.command.name)}</span>`;
			return `<div class="context">${this.avatar(message.command.userId, "small")}${this.name(message.command.userId)}<span class="muted"> used </span>${command}</div>`;
		}
		if (message.replyTo === null) return "";
		const inTranscript = this.data.messages.some((other) => other.id === message.replyTo);
		if (message.reply === null) {
			return `<div class="context"><span class="muted">Original message was deleted</span></div>`;
		}
		const preview =
			escapeHtml(markdownPreview(message.reply.content, this.data, UNNAMED).slice(0, 100)) ||
			"<em>Click to see attachment</em>";
		const text = inTranscript ? `<a href="#m${message.replyTo}">${preview}</a>` : `<span>${preview}</span>`;
		return `<div class="context">${message.reply.authorId === null ? "" : `${this.avatar(message.reply.authorId, "small")}${this.name(message.reply.authorId)}`}${text}</div>`;
	}

	system(message: TranscriptMessage): string {
		const who = this.name(message.authorId);
		const time = `<time>${escapeHtml(when(message.createdAt))}</time>`;
		const lines: Record<Exclude<TranscriptMessage["kind"], "default">, [string, string]> = {
			pin: [
				"📌",
				`${who} pinned ${message.replyTo !== null && this.data.messages.some((other) => other.id === message.replyTo) ? `<a href="#m${message.replyTo}">a message</a>` : "a message"} to this channel.`,
			],
			join: ["➡️", `${who} joined the server.`],
			boost: ["🚀", `${who} boosted the server.`],
			thread: ["🧵", `${who} started a thread: <strong>${escapeHtml(message.content)}</strong>`],
		};
		const [icon, line] = lines[message.kind === "default" ? "pin" : message.kind];
		return `<div class="message system" id="m${message.id}"><div class="line"><div class="gutter"><span class="system-icon" aria-hidden="true">${icon}</span></div><div class="content"><p>${line} ${time}</p>${this.body({ ...message, content: "" })}</div></div></div>`;
	}

	messages(): string {
		const out: string[] = [];
		let previous: TranscriptMessage | null = null;

		for (const message of this.data.messages) {
			if (message.kind !== "default") {
				out.push(this.system(message));
				previous = null;
				continue;
			}
			const startsGroup =
				previous?.authorId !== message.authorId ||
				message.replyTo !== null ||
				message.command !== null ||
				Date.parse(message.createdAt) - Date.parse(previous.createdAt) > GROUP_WITHIN_MS;
			const highlight = message.mentionsEveryone ? " mentioned" : "";
			const v2 =
				message.components.some((component) => component.type !== "row") &&
				messageText({ ...message, content: "" }) !== "";

			if (startsGroup) {
				const person = this.person(message.authorId);
				out.push(
					`<div class="message first${highlight}" id="m${message.id}">${this.context(message)}<div class="line"><div class="gutter">${this.avatar(message.authorId, "large")}</div><div class="content"><h2 class="head">${this.name(message.authorId)}${person.bot ? '<span class="tag">BOT</span>' : ""}<time>${escapeHtml(when(message.createdAt))}</time></h2>${this.body(message)}</div></div></div>`,
				);
			} else {
				out.push(
					`<div class="message${highlight}${v2 ? " v2" : ""}" id="m${message.id}"><div class="line"><div class="gutter"><time class="hover-time">${escapeHtml(TIME.format(new Date(message.createdAt)))}</time></div><div class="content">${this.body(message)}</div></div></div>`,
				);
			}
			previous = message;
		}
		return out.join("\n");
	}

	header(): string {
		const name = (id: string | null): string => (id === null ? "Nobody" : escapeHtml(this.person(id).name));
		const rows: [string, string][] = [
			["Opened by", name(this.data.ownerId)],
			["Claimed by", name(this.data.claimedById)],
			["Closed by", name(this.data.closedById)],
			["Opened", escapeHtml(when(this.data.openedAt))],
			["Closed", escapeHtml(when(this.data.closedAt))],
			["Messages", String(this.data.messages.length)],
		];
		const icon =
			this.picture(this.data.guildIcon, "", "guild-icon") ||
			`<span class="guild-icon blank">${escapeHtml(this.data.guildName.slice(0, 1).toUpperCase())}</span>`;
		return `<header><div class="guild">${icon}<div><div class="guild-name">${escapeHtml(this.data.guildName)}</div><h1>#${escapeHtml(this.data.channelName)}</h1></div></div><dl>${rows.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join("")}</dl></header>`;
	}
}

const STYLE = `
:root { color-scheme: dark light;
  --bg: #313338; --text: #dbdee1; --strong: #f2f3f5; --muted: #949ba4; --link: #00a8fc;
  --panel: #2b2d31; --deep: #1e1f22; --line: #3f4147; --spine: #4e5058; --hover: #2e3035;
  --mention: #c9cdfb; --mention-bg: rgba(88, 101, 242, 0.3); --tag: #5865f2;
  --highlight: rgba(240, 178, 50, 0.08); --highlight-line: #f0b232;
  --primary: #5865f2; --secondary: #4e5058; --success: #248046; --danger: #da373c; }
@media (prefers-color-scheme: light) { :root {
  --bg: #ffffff; --text: #313338; --strong: #060607; --muted: #5c5e66; --link: #0063d3;
  --panel: #f2f3f5; --deep: #e3e5e8; --line: #e1e2e4; --spine: #c4c9ce; --hover: #f7f7f8;
  --mention: #4752c4; --mention-bg: rgba(88, 101, 242, 0.15); --secondary: #6d6f78; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.375 "gg sans", "Noto Sans", "Helvetica Neue", Helvetica, Arial, sans-serif; }
a { color: var(--link); text-underline-offset: 2px; }
header { display: flex; flex-wrap: wrap; gap: 16px 32px; align-items: center; justify-content: space-between; padding: 16px; border-bottom: 1px solid var(--line); }
.guild { display: flex; gap: 12px; align-items: center; }
.guild-icon { width: 48px; height: 48px; border-radius: 16px; flex: none; }
.guild-name { color: var(--muted); font-size: 14px; }
h1 { margin: 0; color: var(--strong); font-size: 20px; line-height: 1.2; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0; font-size: 14px; }
dt { color: var(--muted); } dd { margin: 0; color: var(--strong); }
main { padding: 16px 0 8px; }
.start, .note { margin: 0 16px 16px; color: var(--muted); font-size: 14px; }
.note { padding: 8px 12px; border-left: 4px solid var(--highlight-line); border-radius: 4px; background: var(--panel); }
.message { position: relative; padding: 2px 16px 2px 0; }
.message.first { margin-top: 17px; }
.message:hover { background: var(--hover); }
.message.mentioned { background: var(--highlight); box-shadow: inset 2px 0 0 var(--highlight-line); }
.line { display: flex; }
.gutter { width: 72px; flex: none; display: flex; justify-content: center; }
.content { min-width: 0; flex: 1; }
.avatar { display: inline-block; flex: none; border-radius: 50%; object-fit: cover; }
.avatar.large { width: 40px; height: 40px; margin-top: 2px; }
.avatar.small { width: 16px; height: 16px; margin-right: 4px; }
.blank { display: inline-flex; align-items: center; justify-content: center; background: var(--primary); color: #ffffff; font-weight: 600; }
.avatar.large.blank { font-size: 16px; } .avatar.small.blank { font-size: 9px; }
.pic { display: inline-block; background-size: cover; background-position: center; background-repeat: no-repeat; }
.head { margin: 0; font-size: 16px; font-weight: 400; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.name { color: var(--strong); font-weight: 500; }
.tag { padding: 0 4px; border-radius: 3px; background: var(--tag); color: #ffffff; font-size: 10px; font-weight: 600; line-height: 15px; vertical-align: 2px; }
time { color: var(--muted); font-size: 12px; }
.hover-time { opacity: 0; font-size: 11px; line-height: 22px; }
.message:hover .hover-time { opacity: 1; }
@media (hover: none) { .hover-time { opacity: 1; } }
.context { display: flex; align-items: center; gap: 4px; margin-left: 72px; color: var(--muted); font-size: 14px; position: relative; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.context::before { content: ""; position: absolute; left: -36px; top: 8px; width: 30px; height: 10px; border-left: 2px solid var(--spine); border-top: 2px solid var(--spine); border-top-left-radius: 6px; }
.context a, .context span { color: var(--muted); } .context .name { font-weight: 500; }
.command { color: var(--link) !important; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.edited, .muted { color: var(--muted); font-size: 10px; }
.muted { font-size: inherit; }
strong { font-weight: 700; }
code { padding: 0 3px; border-radius: 4px; background: var(--deep); font: 85% Consolas, "Andale Mono WT", "Andale Mono", "Lucida Console", Monaco, monospace; }
pre { margin: 6px 0 0; padding: 8px; max-width: 90%; border: 1px solid var(--deep); border-radius: 4px; background: var(--panel); white-space: pre-wrap; overflow-wrap: anywhere; }
pre code { padding: 0; background: none; font-size: 14px; }
blockquote { margin: 0; padding: 0 8px 0 12px; border-left: 4px solid var(--spine); border-radius: 4px; }
.heading { display: block; margin: 8px 0 4px; color: var(--strong); font-weight: 700; }
.h1 { font-size: 24px; } .h2 { font-size: 20px; } .h3 { font-size: 16px; }
small { display: block; color: var(--muted); font-size: 13px; }
.mention { padding: 0 2px; border-radius: 3px; background: var(--mention-bg); color: var(--mention); font-weight: 500; }
.stamp { padding: 0 2px; border-radius: 3px; background: var(--deep); color: var(--text); font-size: inherit; }
.emoji.inline { width: 1.375em; height: 1.375em; vertical-align: -0.3em; }
.emoji.jumbo { width: 48px; height: 48px; }
.emoji.reaction { width: 16px; height: 16px; } .emoji-text.reaction { font-size: 15px; line-height: 16px; }
.spoiler input, .spoiler-picture input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.spoiler span { border-radius: 3px; background: var(--deep); color: transparent; cursor: pointer; }
.spoiler span * { visibility: hidden; }
.spoiler input:checked + span { background: var(--mention-bg); color: inherit; cursor: auto; }
.spoiler input:checked + span * { visibility: visible; }
.spoiler input:focus-visible + span { outline: 2px solid var(--link); }
.spoiler-picture { display: inline-block; overflow: hidden; border-radius: 8px; cursor: pointer; }
.spoiler-picture > :not(input) { filter: blur(44px); }
.spoiler-picture input:checked ~ * { filter: none; }
.spoiler-picture input:focus-visible ~ * { outline: 2px solid var(--link); }
.attachment { margin-top: 4px; }
.attachment-picture { display: block; max-width: 100%; border-radius: 8px; object-fit: cover; }
.file { display: flex; align-items: center; gap: 8px; width: fit-content; max-width: 432px; margin-top: 4px; padding: 10px 12px; border: 1px solid var(--deep); border-radius: 8px; background: var(--panel); overflow-wrap: anywhere; }
.file-icon { font-size: 26px; } .file small { font-size: 12px; }
.sticker { display: block; width: 160px; height: 160px; margin-top: 4px; background-size: contain; object-fit: contain; }
.embed { display: grid; max-width: 520px; margin-top: 4px; padding: 8px 16px 16px 12px; border-left: 4px solid var(--deep); border-radius: 4px; background: var(--panel); }
.embed-grid { display: flex; gap: 16px; }
.embed-main { min-width: 0; flex: 1; }
.embed-author { display: flex; align-items: center; gap: 8px; margin-top: 8px; color: var(--strong); font-size: 14px; font-weight: 600; }
.embed-author a { color: var(--strong); }
.embed-icon { width: 24px; height: 24px; border-radius: 50%; flex: none; }
.embed-title { margin-top: 8px; color: var(--strong); font-weight: 600; }
.embed-text { margin-top: 8px; font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; }
.embed-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 8px; font-size: 14px; }
.embed-field { grid-column: 1 / -1; white-space: pre-wrap; overflow-wrap: anywhere; } .embed-field.inline { grid-column: auto; }
.embed-field-name { color: var(--strong); font-weight: 600; }
.embed-thumbnail { width: 80px; height: 80px; margin-top: 8px; border-radius: 4px; flex: none; object-fit: contain; background-size: contain; }
.embed-image { display: block; width: 100%; max-width: 400px; aspect-ratio: 16 / 9; margin-top: 16px; border-radius: 4px; object-fit: contain; background-size: contain; background-position: left; }
img.embed-image { aspect-ratio: auto; height: auto; }
.embed-footer { display: flex; align-items: center; gap: 8px; margin-top: 8px; color: var(--muted); font-size: 12px; }
.embed-footer .embed-icon { width: 20px; height: 20px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.button { text-decoration: none; display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 2px 16px; border-radius: 8px; color: #ffffff; font-size: 14px; font-weight: 500; }
.b-primary { background: var(--primary); } .b-secondary, .b-link, .b-premium { background: var(--secondary); }
.b-success { background: var(--success); } .b-danger { background: var(--danger); }
.button.disabled { opacity: 0.5; }
.arrow { font-size: 12px; }
.select { display: inline-flex; justify-content: space-between; align-items: center; width: 100%; max-width: 400px; min-height: 40px; padding: 8px 12px; border: 1px solid var(--deep); border-radius: 8px; background: var(--panel); color: var(--muted); font-size: 14px; }
.container { display: grid; gap: 8px; max-width: 600px; margin-top: 4px; padding: 16px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
.container.accented { border-left-width: 4px; }
.container .row { margin-top: 0; }
.v2-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.separator { width: 100%; margin: 4px 0; border: 0; border-top: 1px solid var(--line); }
.separator.large { margin: 12px 0; } .separator.blank { border-color: transparent; }
.section { display: flex; gap: 16px; justify-content: space-between; align-items: flex-start; }
.thumbnail { width: 85px; height: 85px; border-radius: 8px; flex: none; object-fit: cover; }
.gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px; max-width: 520px; }
.gallery-item { display: block; width: 100%; aspect-ratio: 1; border-radius: 8px; object-fit: cover; }
.reactions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.reaction { display: inline-flex; align-items: center; gap: 6px; padding: 2px 6px; border: 1px solid transparent; border-radius: 8px; background: var(--panel); color: var(--muted); font-size: 14px; font-weight: 600; }
.system p { margin: 0; color: var(--muted); }
.system .name { color: var(--strong); }
.system-icon { line-height: 22px; }
.message.system { padding-top: 4px; padding-bottom: 4px; }
footer { padding: 16px; border-top: 1px solid var(--line); color: var(--muted); font-size: 13px; text-align: center; }
@media (max-width: 600px) { .gutter { width: 56px; } .context { margin-left: 56px; } .embed-fields { grid-template-columns: 1fr; } }
`;

export function transcriptHtml(data: TicketTranscript, images: TranscriptImages = {}): string {
	const page = new Page(data, images);
	const count = data.messages.length;
	const start = data.earlierLeftOut
		? '<p class="note">This ticket had more messages than a transcript keeps. The earliest are left out.</p>'
		: `<p class="start">This is the start of the #${escapeHtml(data.channelName)} channel.</p>`;
	const notes = [
		data.messages.some((message) => message.attachments.length > 0)
			? '<p class="note">Files other than pictures are links to Discord, which stop working a while after the ticket’s channel is deleted.</p>'
			: "",
		count === 0 ? '<p class="note">Nobody wrote anything in this ticket.</p>' : "",
	];

	return [
		"<!doctype html>",
		'<html lang="en">',
		"<head>",
		'<meta charset="utf-8">',
		`<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		'<meta name="referrer" content="no-referrer">',
		`<title>#${escapeHtml(data.channelName)} · ${escapeHtml(data.guildName)}</title>`,
		`<style>${STYLE}</style>`,
		embeddedPictures(images),
		"</head>",
		"<body>",
		page.header(),
		`<main>${start}${notes.join("")}${page.messages()}</main>`,
		`<footer>Exported ${String(count)} message${count === 1 ? "" : "s"}. Times are in UTC.</footer>`,
		embeddedData(data),
		"</body>",
		"</html>",
	].join("\n");
}
