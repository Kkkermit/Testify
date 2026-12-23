import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { botName } from "@core/brand";
import { defineMessageHandler } from "@core/message";
import { getAntiLink } from "@database/repositories/antiLinkRepository";
import { recordAction } from "@lib/bot";
import { canPostNow, cleanupFooter, embed, TIDY_AFTER_MS } from "@lib/discord";
import { escapeMarkdown } from "@lib/format";
import { containsLink, issueWarning } from "@lib/moderation";

export default defineMessageHandler({
	name: "antiLink",
	// Ahead of the prefix commands, which stop the chain, so a command cannot carry a link past the filter.
	order: 9,
	async run(message, client) {
		if (!message.guild || !message.member) return;
		if (!containsLink(message.content)) return;

		const settings = await getAntiLink(message.guild.id);
		if (!settings) return;

		const bypass = Object.hasOwn(PermissionsBitField.Flags, settings.bypassPermission)
			? PermissionsBitField.Flags[settings.bypassPermission as keyof typeof PermissionsBitField.Flags]
			: null;
		if (bypass !== null && message.member.permissions.has(bypass)) return;

		const deleted = await message.delete().then(
			() => true,
			() => false,
		);
		if (deleted) recordAction(client, "link_deleted", message.guild.id);

		// Counted like any other warning, so a server's punishment steps apply to repeated links too.
		await issueWarning({
			guild: message.guild,
			user: message.author,
			member: message.member,
			moderator: { id: client.user?.id ?? "0", tag: botName() },
			reason: "Posted a forbidden link",
			notify: false,
		});

		if (!message.channel.isSendable() || !canPostNow(message.channel, [PermissionFlagsBits.EmbedLinks])) return true;

		const notice = await message.channel.send({
			embeds: [
				embed({
					category: "moderation",
					title: "Link removed",
					description: `${message.author}, links are not allowed in **${escapeMarkdown(message.guild.name)}**.`,
					footer: cleanupFooter(),
				}),
			],
		});

		client.timers.after(`tidy:${notice.id}`, TIDY_AFTER_MS, async () => {
			await notice.delete().catch(() => null);
		});

		return true;
	},
});
