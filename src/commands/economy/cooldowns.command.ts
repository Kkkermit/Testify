import { type EconomyCooldownKey } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { requireAccount } from "@database/repositories/economyRepository";
import { embed, reply } from "@lib/discord";
import { heldItems, readyAt } from "@lib/economy";
import { formatDuration } from "@lib/format";

const TRACKED: {
	key: EconomyCooldownKey;
	label: string;
	emoji: string;
	command: string;
	/** Listed only while this is owned. */
	itemId?: string;
}[] = [
	{ key: "daily", label: "Daily reward", emoji: "\u{1f4c5}", command: "/daily" },
	{ key: "work", label: "Work", emoji: "\u{1f4bc}", command: "/work" },
	{ key: "rob", label: "Rob", emoji: "\u{1f978}", command: "/rob" },
	{ key: "heist", label: "Heist", emoji: "\u{1f3ad}", command: "/heist" },
	{ key: "beg", label: "Beg", emoji: "\u{1f450}", command: "/beg" },
	{ key: "fish", label: "Fishing", emoji: "🎣", command: "/inventory", itemId: "fishing_rod" },
	{ key: "hunt", label: "Hunting", emoji: "🔫", command: "/inventory", itemId: "hunting_rifle" },
];

export default defineCommand({
	name: "cooldowns",
	description: "Shows your active economy cooldowns.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const account = await requireAccount(guild.id, interaction.user.id);
		const now = Date.now();

		const owned = heldItems(account).map((item) => item.itemId);
		const tracked = TRACKED.filter(({ itemId }) => itemId === undefined || owned.includes(itemId));

		const fields = tracked.map((entry) => {
			const remaining = readyAt(account, entry.key) - now;

			return {
				name: `${entry.emoji} ${entry.label}`,
				value:
					remaining > 0
						? `\u23f3 ${formatDuration(remaining)}\n\`${entry.command}\``
						: `\u2705 Ready\n\`${entry.command}\``,
				inline: true,
			};
		});

		await reply(interaction, {
			embeds: [
				embed({
					category: "economy",
					title: "Your cooldowns",
					description: "When each economy command is next available.",
					fields,
				}),
			],
		});
	},
});
