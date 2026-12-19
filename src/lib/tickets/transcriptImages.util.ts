import { fetchRaw } from "@lib/infra/http.util";
import {
	emojiUrl,
	imageKey,
	type MarkdownNode,
	messageText,
	parseDiscordMarkdown,
	stickerUrl,
	type TicketTranscript,
	TRANSCRIPT_IMAGE_HOSTS,
	TRANSCRIPT_LIMITS,
	type TranscriptComponent,
	type TranscriptImages,
} from "@testify/shared";

/**
 * Pictures saved into a transcript file at close, since Discord's links to a deleted channel's files stop working
 * within a day: avatars and emoji first, then what people attached, then the bots' cards.
 */

const SAVED_AT_ONCE = 4;
const PER_PICTURE_TIMEOUT_MS = 8_000;

/** Signs of each saved type in its first bytes, so a page served as a picture is never kept as one. */
function sniff(bytes: Uint8Array): string | null {
	const ascii = (from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));
	if (ascii(1, 4) === "PNG" && bytes[0] === 0x89) return "image/png";
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
	if (ascii(0, 4) === "GIF8") return "image/gif";
	if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
	return null;
}

function onDiscord(url: string): boolean {
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:" && TRANSCRIPT_IMAGE_HOSTS.has(parsed.hostname);
	} catch {
		return false;
	}
}

interface Wanted {
	/** The address the transcript names, whose key the page looks the picture up by. */
	url: string;
	/** Where to fetch it from, in order: a scaled copy first where Discord's media proxy can make one. */
	from: string[];
}

/** A screenshot is saved through Discord's media proxy, scaled to `imageWidth`, with the original as the fallback. */
function attachmentSources(url: string, width: number | null, height: number | null, gif: boolean): string[] {
	const parsed = new URL(url);
	if (parsed.hostname !== "cdn.discordapp.com" || !parsed.pathname.startsWith("/attachments/")) return [url];
	parsed.hostname = "media.discordapp.net";
	if (width !== null && height !== null && width > TRANSCRIPT_LIMITS.imageWidth) {
		parsed.searchParams.set("width", String(TRANSCRIPT_LIMITS.imageWidth));
		parsed.searchParams.set("height", String(Math.max(1, Math.round((height * TRANSCRIPT_LIMITS.imageWidth) / width))));
	}
	if (!gif) parsed.searchParams.set("format", "webp");
	return [parsed.href, url];
}

function emojiIn(nodes: MarkdownNode[], found: string[]): void {
	for (const node of nodes) {
		if (node.type === "emoji") found.push(emojiUrl(node));
		if ("children" in node) emojiIn(node.children, found);
	}
}

function componentPictures(components: readonly TranscriptComponent[], found: string[], emoji: string[]): void {
	for (const component of components) {
		if (component.type === "row") {
			for (const item of component.items) {
				if (item.type === "button" && item.emoji?.id)
					emoji.push(emojiUrl({ id: item.emoji.id, animated: item.emoji.animated }));
			}
		}
		if (component.type === "section" && component.accessory?.type === "thumbnail")
			found.push(component.accessory.image.url);
		if (component.type === "gallery") found.push(...component.items.map((item) => item.url));
		if (component.type === "container") componentPictures(component.children, found, emoji);
	}
}

/** Every picture a transcript draws, each once, most worth keeping first. */
export function picturesOf(data: TicketTranscript): Wanted[] {
	const small: string[] = [];
	const attached: Wanted[] = [];
	const cards: string[] = [];

	if (data.guildIcon !== null) small.push(data.guildIcon);
	for (const person of Object.values(data.people)) if (person.avatar !== null) small.push(person.avatar);

	for (const message of data.messages) {
		emojiIn(parseDiscordMarkdown(messageText(message)), small);
		for (const embed of message.embeds) {
			for (const text of [embed.description ?? "", ...embed.fields.map((field) => field.value)]) {
				emojiIn(parseDiscordMarkdown(text), small);
			}
			for (const icon of [embed.author?.icon, embed.footer?.icon]) if (icon) small.push(icon);
			for (const picture of [embed.thumbnail, embed.image]) if (picture !== null) cards.push(picture.url);
		}
		for (const reaction of message.reactions) {
			if (reaction.emoji.id !== null)
				small.push(emojiUrl({ id: reaction.emoji.id, animated: reaction.emoji.animated }));
		}
		for (const file of message.attachments) {
			if (!/^image\/(png|jpeg|gif|webp)$/.test(file.contentType ?? "")) continue;
			attached.push({
				url: file.url,
				from: attachmentSources(file.url, file.width, file.height, file.contentType === "image/gif"),
			});
		}
		componentPictures(message.components, cards, small);
		for (const sticker of message.stickers) {
			const url = stickerUrl(sticker);
			if (url !== null) cards.push(url);
		}
	}

	const seen = new Set<string>();
	return [
		...small.map((url) => ({ url, from: [url] })),
		...attached,
		...cards.map((url) => ({ url, from: [url] })),
	].filter((wanted) => {
		const key = imageKey(wanted.url);
		if (seen.has(key) || !wanted.from.some(onDiscord)) return false;
		seen.add(key);
		return true;
	});
}

/** The body up to `max` bytes, or null as soon as it is longer, without reading the rest. */
async function cappedBody(response: Response, max: number): Promise<Uint8Array | null> {
	if (Number(response.headers.get("content-length") ?? "0") > max) {
		await response.body?.cancel();
		return null;
	}
	const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader();
	if (reader === undefined) return null;
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > max) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}
	return Buffer.concat(chunks);
}

async function download(
	wanted: Wanted,
	deadline: number,
	now: () => number,
): Promise<{ uri: string; bytes: number } | null> {
	for (const url of wanted.from) {
		const left = deadline - now();
		if (left <= 0) return null;
		if (!onDiscord(url)) continue;
		// A picture Discord no longer serves, or serves too large, stays a link in the transcript.
		const response = await fetchRaw("discord-cdn", url, {
			recorded: false,
			timeoutMs: Math.min(PER_PICTURE_TIMEOUT_MS, left),
		}).catch(() => null);
		if (response === null) continue;
		const bytes = await cappedBody(response, TRANSCRIPT_LIMITS.maxImageBytes).catch(() => null);
		const type = bytes === null ? null : sniff(bytes);
		if (bytes !== null && type !== null) {
			return { uri: `data:${type};base64,${Buffer.from(bytes).toString("base64")}`, bytes: bytes.byteLength };
		}
	}
	return null;
}

/** Downloads what fits the budget and the deadline, several at once; whatever does not stays a link. */
export async function savePictures(data: TicketTranscript, now: () => number = Date.now): Promise<TranscriptImages> {
	const queue = picturesOf(data);
	const images: TranscriptImages = {};
	const deadline = now() + TRANSCRIPT_LIMITS.imageDeadlineMs;
	let spent = 0;

	const worker = async (): Promise<void> => {
		for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
			if (spent >= TRANSCRIPT_LIMITS.imageBudgetBytes) return;
			const saved = await download(next, deadline, now);
			if (saved === null || spent + saved.bytes > TRANSCRIPT_LIMITS.imageBudgetBytes) continue;
			spent += saved.bytes;
			images[imageKey(next.url)] = saved.uri;
		}
	};
	await Promise.all(Array.from({ length: SAVED_AT_ONCE }, worker));
	return images;
}
