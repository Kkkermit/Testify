import { defineMessageHandler } from "@core/message";
import { getActivitySettings } from "@database/repositories/botSettingsRepository";
import { openConversationOf } from "@database/repositories/modmailRepository";
import { attachDirectMessagePost, recordDirectMessage } from "@database/repositories/profileRepository";
import { dmLogMessage, loggedUser } from "@lib/bot";

export default defineMessageHandler({
	name: "directMessageLog",
	order: 1,
	async run(message, client) {
		if (message.guild !== null) return;

		const channelId = client.env.CHANNEL_DM_LOG;
		const { directMessages: recording } = await getActivitySettings();
		if (!recording && channelId === undefined) return;

		// A message in an open mod mail conversation is for that server's staff, not the operator.
		if ((await openConversationOf(message.author.id)) !== null) return;

		const attachmentUrls = [...message.attachments.values()].map((file) => file.url);
		// Kept for the DM log's buttons even with the console's switch off, as it always was.
		await recordDirectMessage({
			messageId: message.id,
			authorId: message.author.id,
			authorTag: message.author.username,
			content: message.content,
			attachmentUrls,
		});
		if (channelId === undefined) return;

		const channel = await client.channels.fetch(channelId).catch(() => null);
		if (!channel?.isTextBased() || !channel.isSendable()) return;

		const posted = await channel.send(
			dmLogMessage(loggedUser(message.author), {
				content: message.content,
				sentAt: message.createdAt,
				attachmentUrls,
			}),
		);
		await attachDirectMessagePost(message.id, posted.id);
	},
});
