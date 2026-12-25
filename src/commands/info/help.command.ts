import { instanceConfig } from "@config/instance";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { getPrefix } from "@database/repositories/prefixRepository";
import { reply } from "@lib/discord";
import { inlineCode, truncate } from "@lib/format";
import {
	categoryControls,
	categoryMenu,
	categoryPage,
	commandPage,
	helpHome,
	helpLinks,
	isListed,
	pagesOf,
	resolveCategory,
} from "@lib/info";

export default defineCommand({
	name: "help",
	description: "Everything the bot can do, category by category.",
	category: "info",
	private: true,
	aliases: ["commands", "h"],
	options: [{ name: "query", description: "A command or category name.", type: "string", autocomplete: true }],

	async run(interaction, client) {
		const prefix = interaction.guild ? await getPrefix(interaction.guild.id) : instanceConfig().defaultPrefix;
		const query = interaction.options.getString("query")?.toLowerCase().trim();
		const surface = "slash";

		if (query !== undefined && query !== "") {
			const alias = client.aliases.get(query)?.split(" ")[0];
			const command = client.commands.get(query) ?? client.commands.get(alias ?? "");

			if (command !== undefined && (isListed(command) || client.isOwner(interaction.user.id))) {
				await reply(interaction, { embeds: [commandPage(command, surface, prefix)] });
				return;
			}

			const category = resolveCategory(query);
			// A category whose every command is switched off on this bot is nothing to browse.
			const pages = category === null ? [] : pagesOf(client, category).filter((page) => page.length > 0);
			if (category !== null && pages.length > 0) {
				await reply(interaction, {
					embeds: [categoryPage(client, category, 0, surface, prefix)],
					components: [
						categoryMenu(client, surface, category, interaction.user.id),
						categoryControls(category, 0, pages.length, surface, interaction.user.id),
					],
				});
				return;
			}

			throw new UserFacingError(
				`Nothing matches ${inlineCode(truncate(query, 100))}. Run \`/help\` on its own to browse everything.`,
			);
		}

		await reply(interaction, {
			embeds: [helpHome(client, surface, prefix)],
			components: [categoryMenu(client, surface, null, interaction.user.id), helpLinks(client)],
		});
	},

	async autocomplete(interaction, client) {
		const query = interaction.options.getFocused().toLowerCase();
		const names = [...client.commands.filter(isListed).keys()].filter((name) => name.includes(query)).slice(0, 25);
		await interaction.respond(names.map((name) => ({ name, value: name })));
	},
});
