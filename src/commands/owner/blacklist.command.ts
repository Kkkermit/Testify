import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import {
	addToBlacklist,
	countBlacklist,
	listBlacklist,
	removeFromBlacklist,
} from "@database/repositories/blacklistRepository";
import { embed, peopleById, personText, reply, successEmbed } from "@lib/discord";
import { discordTime, escapeMarkdown, truncate } from "@lib/format";
import { assertBlacklistable } from "@lib/moderation";
import { BLACKLIST_LIMITS } from "@testify/shared";

const LISTED = 20;
/** Short enough that every entry listed fits in one embed. */
const LISTED_REASON = 80;

export default defineCommand({
	name: "blacklist",
	description: "Blocks users from using the bot.",
	category: "owner",
	private: true,
	ownerOnly: true,
	subcommands: [
		{
			name: "add",
			description: "Blacklist a user.",
			options: [
				{ name: "user", description: "Who to blacklist.", type: "user", required: true },
				{ name: "reason", description: "Why.", type: "string", maxLength: BLACKLIST_LIMITS.maxReason },
			],
			async run(interaction, client) {
				const target = interaction.options.getUser("user", true);
				assertBlacklistable(client, target.id);

				await addToBlacklist(target.id, interaction.options.getString("reason") ?? "No reason provided");
				await reply(interaction, {
					embeds: [successEmbed(`${personText(target)} has been blacklisted.`)],
				});
			},
		},
		{
			name: "remove",
			description: "Remove a user from the blacklist.",
			options: [{ name: "user", description: "Who to unblock.", type: "user", required: true }],
			async run(interaction) {
				const target = interaction.options.getUser("user", true);
				const removed = await removeFromBlacklist(target.id);
				if (!removed) throw new UserFacingError("That user is not blacklisted.");

				await reply(interaction, {
					embeds: [successEmbed(`${personText(target)} has been removed from the blacklist.`)],
				});
			},
		},
		{
			name: "list",
			description: "Show everyone on the blacklist.",
			async run(interaction) {
				const [entries, total] = await Promise.all([listBlacklist(LISTED), countBlacklist()]);
				const nameOf = await peopleById(
					interaction.client,
					entries.map(({ userId }) => userId),
				);

				await reply(interaction, {
					embeds: [
						embed({
							category: "owner",
							title: `Blacklist (${total})`,
							description:
								entries
									.map(
										(entry) =>
											`${nameOf(entry.userId)} \u2014 ${escapeMarkdown(truncate(entry.reason, LISTED_REASON))} (${discordTime(entry.createdAt, "R")})`,
									)
									.join("\n") || "Nobody is blacklisted.",
							...(total > entries.length ? { footer: `The newest ${entries.length} of ${total}` } : {}),
						}),
					],
				});
			},
		},
	],
});
