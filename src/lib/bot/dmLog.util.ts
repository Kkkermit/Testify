import { type BaseMessageOptions, ButtonStyle, DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { LIMITS } from "@config/constants";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { logAuthor, type LoggedUser, loggedUserText } from "@lib/bot/logFields.util";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { discordTime, escapeMarkdown } from "@lib/format/format.util";

/** The post a direct message to the bot becomes in the DM log, and the controls under it. */

export const DM_LOG_ID = "dmlog";

interface LoggedDirectMessage {
	content: string;
	sentAt: Date;
	attachmentUrls: readonly string[];
}

/** The file's own name, read from its address, since only the address is kept. */
export function attachmentName(url: string): string {
	const path = url.split("?")[0] ?? url;
	const name = path.slice(path.lastIndexOf("/") + 1);
	try {
		return decodeURIComponent(name) || "attachment";
	} catch {
		// A `%` in the name that is not an escape, which `decodeURIComponent` refuses.
		return name;
	}
}

function isImage(url: string): boolean {
	return /\.(?:png|jpe?g|gif|webp)$/i.test(url.split("?")[0] ?? "");
}

/** Where the reader is: the message itself, or the sender's details. */
type DmLogView = "message" | "user";

export function dmLogRow(authorId: string, view: DmLogView): ReturnType<typeof row>[] {
	return [
		row(
			view === "message"
				? button({ id: customId(DM_LOG_ID, "info", authorId), label: "User info", style: ButtonStyle.Primary })
				: button({
						id: customId(DM_LOG_ID, "back", authorId),
						label: "Back to message",
						emoji: "↩️",
						style: ButtonStyle.Secondary,
					}),
			button({ id: customId(DM_LOG_ID, "reply", authorId), label: "Reply", style: ButtonStyle.Success }),
		),
	];
}

export function dmLogMessage(author: LoggedUser, dm: LoggedDirectMessage): BaseMessageOptions {
	const image = dm.attachmentUrls.find(isImage);
	const links = dm.attachmentUrls.map((url) => `[${escapeMarkdown(attachmentName(url))}](${url})`);
	// Whole links only, since half of one opens nothing.
	while (links.join("\n").length > LIMITS.embedFieldValue) links.pop();

	return {
		embeds: [
			embed({
				category: "info",
				author: logAuthor(author),
				title: "📨 Direct message received",
				description: dm.content || "*No text content.*",
				fields: [
					{ name: "User", value: loggedUserText(author), inline: true },
					{
						name: "Sent",
						value: `${discordTime(dm.sentAt, "F")}\n-# ${discordTime(dm.sentAt, "R")}`,
						inline: true,
					},
					...(dm.attachmentUrls.length > 0
						? [{ name: `Attachments (${String(dm.attachmentUrls.length)})`, value: links.join("\n") }]
						: []),
				],
				thumbnail: author.avatarUrl,
				footer: `User ID ${author.id}`,
				...(image !== undefined ? { image } : {}),
			}),
		],
		components: dmLogRow(author.id, "message"),
		allowedMentions: { parse: [] },
	};
}

/** Sends as the bot, mentioning nobody; false when the person does not accept direct messages from it, or is gone. */
export async function replyToDirectMessage(client: TestifyClient, userId: string, text: string): Promise<boolean> {
	const user = await client.users.fetch(userId).catch((error: unknown) => {
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownUser) return null;
		throw error;
	});
	if (user === null) return false;
	try {
		await user.send({ content: text, allowedMentions: { parse: [] } });
		return true;
	} catch (error) {
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser)
			return false;
		throw error;
	}
}
