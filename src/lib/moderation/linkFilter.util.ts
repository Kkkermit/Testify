import { type Message, PermissionFlagsBits } from "discord.js";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { recordAction } from "@lib/bot/shardlens.util";
import { canPostNow } from "@lib/discord/channels.util";
import { TIDY_AFTER_MS } from "@lib/discord/discord.constants";
import { embed } from "@lib/discord/embeds.util";
import { shownIn } from "@lib/discord/forwards.util";
import { cleanupFooter } from "@lib/discord/tidyReply.util";
import { escapeMarkdown } from "@lib/format/format.util";
import { containsLink, linksBarred } from "@lib/moderation/contentFilter.util";
import { issueWarning } from "@lib/moderation/warnActions.util";

/** True when the message had a link its author may not post, which is then deleted and warned for. */
export async function filterLinks(message: Message, client: TestifyClient): Promise<boolean> {
	if (!message.guild || !message.member) return false;
	if (!containsLink(shownIn(message).content)) return false;
	if (!(await linksBarred(message.guild.id, message.member.permissions))) return false;

	const deleted = await message.delete().then(
		() => true,
		() => false,
	);
	if (deleted) recordAction(client, "link_deleted", message.guild.id);

	// Counted like any other warning, so a server's punishment steps apply to repeated links too.
	const { outcome } = await issueWarning({
		guild: message.guild,
		user: message.author,
		member: message.member,
		moderator: { id: client.user?.id ?? "0", tag: botName() },
		reason: "Posted a forbidden link",
		quietly: true,
	});

	if (!message.channel.isSendable() || !canPostNow(message.channel, [PermissionFlagsBits.EmbedLinks])) return true;

	const notice = await message.channel.send({
		embeds: [
			embed({
				category: "moderation",
				title: deleted ? "Link removed" : "No links here",
				description: `${message.author}, links are not allowed in **${escapeMarkdown(message.guild.name)}**. This was warning ${String(outcome.count)}.`,
				footer: cleanupFooter(),
			}),
		],
	});

	client.timers.after(`tidy:${notice.id}`, TIDY_AFTER_MS, async () => {
		await notice.delete().catch(() => null);
	});

	return true;
}
