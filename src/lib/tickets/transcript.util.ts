import { AttachmentBuilder, type TextChannel } from "discord.js";

/** Schemes a transcript may link to; any other, such as `javascript:`, runs in the browser of whoever opens the file. */
const SAFE_SCHEMES = new Set(["http", "https", "mailto"]);

/** The renderer is React, which writes every attribute as `name="value"` with the quotes inside escaped. */
const URL_ATTRIBUTE = /(\s(?:href|src|url)=")([^"]*)(")/gi;

const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(amp|quot|lt|gt|apos));/gi;
const NAMED: Record<string, string> = { amp: "&", quot: '"', lt: "<", gt: ">", apos: "'" };

function unescaped(value: string): string {
	return value.replace(ENTITY, (_match, decimal?: string, hex?: string, name?: string) => {
		if (name !== undefined) return NAMED[name.toLowerCase()] ?? "";
		const code = decimal === undefined ? Number.parseInt(hex ?? "", 16) : Number(decimal);
		return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
	});
}

/** The scheme as a browser reads it, which drops tabs and newlines anywhere and controls and spaces in front. */
export function linkScheme(url: string): string | null {
	// eslint-disable-next-line no-control-regex -- Browsers skip exactly these characters before reading a scheme.
	const cleaned = url.replace(/[\t\n\r]/g, "").replace(/^[\u0000-\u0020]+/, "");
	return /^([a-z][a-z\d+.-]*):/i.exec(cleaned)?.[1]?.toLowerCase() ?? null;
}

/** Any link or picture whose scheme is not a web address points nowhere, since `<javascript:…>` in a ticket becomes one. */
export function withSafeLinks(html: string): string {
	return html.replace(URL_ATTRIBUTE, (whole, open: string, value: string, close: string) => {
		const scheme = linkScheme(unescaped(value));
		return scheme === null || SAFE_SCHEMES.has(scheme) ? whole : `${open}#${close}`;
	});
}

/** The ticket's messages as an HTML file for staff to open; loaded on first use, as the renderer takes a while to load. */
export async function ticketTranscript(channel: TextChannel, ticketId: string): Promise<AttachmentBuilder> {
	const { createTranscript, ExportReturnType } = await import("discord-html-transcripts");
	const html = await createTranscript(channel, { returnType: ExportReturnType.String, poweredBy: false });
	return new AttachmentBuilder(Buffer.from(withSafeLinks(html)), { name: `ticket-${ticketId}.html` });
}
