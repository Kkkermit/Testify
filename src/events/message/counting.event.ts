import { setTimeout as sleep } from "node:timers/promises";
import { type Message, PermissionFlagsBits } from "discord.js";
import { theme } from "@config/theme";
import { defineMessageHandler } from "@core/message";
import { advanceCount, getCounting, resetCount } from "@database/repositories/countingRepository";
import { canPostNow, embed, errorEmbed, replyTemporarily } from "@lib/discord";
import { escapeMarkdown, formatNumber } from "@lib/format";

/** How often a number is judged again because another one moved the count between the read and the write. */
const JUDGE_ATTEMPTS = 3;

/** Numbers typed together can arrive out of order, so one a little ahead waits for those before it. */
const OVERTAKING = { maxAhead: 10, waits: 10, waitMs: 50 } as const;

export default defineMessageHandler({
	name: "counting",
	order: 20,
	async run(message, client) {
		if (!message.guild) return;
		const guildId = message.guild.id;

		let settings = await getCounting(guildId);
		if (settings?.channelId !== message.channelId) return;

		const parsed = Number.parseInt(message.content.trim(), 10);
		if (Number.isNaN(parsed) || String(parsed) !== message.content.trim()) return;

		for (let wait = 0; wait < OVERTAKING.waits; wait += 1) {
			const ahead = parsed - (settings.count + 1);
			if (ahead <= 0 || ahead > OVERTAKING.maxAhead) break;

			await sleep(OVERTAKING.waitMs);
			settings = await getCounting(guildId);
			if (settings?.channelId !== message.channelId) return true;
		}

		for (let attempt = 0; attempt < JUDGE_ATTEMPTS; attempt += 1) {
			const expected = settings.count + 1;

			if (parsed !== expected) {
				if (await resetCount(guildId, settings.count)) {
					await replyTemporarily(
						client,
						message,
						errorEmbed(
							`**${escapeMarkdown(message.author.username)}** broke the chain at **${formatNumber(settings.count)}**. The next number is **1**.`,
						),
					);
					return true;
				}
			} else {
				const advanced = await advanceCount(guildId, expected, message.author.id);
				if (advanced) {
					await message.react(theme.emoji.counting).catch(() => null);
					if (advanced.count >= advanced.maxCount) await celebrate(message, advanced.count, guildId);
					return true;
				}
			}

			const fresh = await getCounting(guildId);
			if (fresh?.channelId !== message.channelId) return true;

			if (parsed === expected && fresh.count === settings.count && fresh.lastUserId === message.author.id) {
				await replyTemporarily(client, message, errorEmbed("You cannot count twice in a row."));
				return true;
			}
			settings = fresh;
		}

		return true;
	},
});

async function celebrate(message: Message, reached: number, guildId: string): Promise<void> {
	await resetCount(guildId, reached);
	if (!message.channel.isSendable() || !canPostNow(message.channel, [PermissionFlagsBits.EmbedLinks])) return;

	await message.channel.send({
		embeds: [
			embed({
				category: "settings",
				title: "Goal reached",
				description: `**${escapeMarkdown(message.author.username)}** counted all the way to **${formatNumber(reached)}**. The counter has been reset.`,
			}),
		],
	});
}
