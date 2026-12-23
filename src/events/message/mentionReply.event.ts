import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { defineMessageHandler } from "@core/message";
import { getPrefix } from "@database/repositories/prefixRepository";
import { partnerButton, partnerLink, partnerNote, projectLinkButtons } from "@lib/bot";
import { canReplyWithEmbed, embed, row } from "@lib/discord";
import { inlineCode } from "@lib/format";

/** Replies when someone mentions the bot on its own, and nothing else. */
export default defineMessageHandler({
	name: "mentionReply",
	order: 5,
	async run(message, client) {
		const botId = client.user?.id;
		if (botId === undefined) return;
		if (!new RegExp(`^<@!?${botId}>$`).test(message.content.trim())) return;
		if (!canReplyWithEmbed(message)) return true;

		const prefix = message.guild === null ? instanceConfig().defaultPrefix : await getPrefix(message.guild.id);
		const partner = partnerLink(client.env, "mention");

		await message.reply({
			embeds: [
				embed({
					category: "info",
					title: `Hello, I am ${botName()}`,
					description: [
						`My prefix here is ${inlineCode(prefix)}.`,
						"",
						`Use \`/help\` or ${inlineCode(`${prefix}help`)} to see everything I can do.`,
						...(partner === null ? [] : ["", partnerNote(partner)]),
					].join("\n"),
					thumbnail: client.user?.displayAvatarURL(),
				}),
			],
			components: [row(...projectLinkButtons("Support"), ...(partner === null ? [] : [partnerButton(partner)]))],
		});

		return true;
	},
});
