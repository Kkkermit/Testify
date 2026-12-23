import { type Message } from "discord.js";

type Shown = Pick<Message, "content" | "attachments" | "embeds" | "components" | "stickers">;

/** A forwarded message is empty itself; the original's words and files come in a snapshot. */
export function shownIn(message: Shown & Pick<Message, "messageSnapshots">): Shown {
	const original = message.messageSnapshots.first();
	if (original === undefined) return message;

	const { content, attachments, embeds, components, stickers } = original;
	return { content: `-# Forwarded\n${content}`.trimEnd(), attachments, embeds, components, stickers };
}
