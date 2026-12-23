import { defineCommand, inGuild } from "@core/command";
import { requireAccountOf } from "@database/repositories/economyRepository";
import { reply } from "@lib/discord";
import { inventoryScreen } from "@lib/economy";

export default defineCommand({
	name: "inventory",
	description: "Shows what you own, and uses it.",
	category: "economy",
	private: true,
	aliases: ["inv", "use", "items"],
	guildOnly: true,
	options: [{ name: "user", description: "Whose inventory to view. Defaults to you.", type: "user" }],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user") ?? interaction.user;
		const account = await requireAccountOf(guild.id, target, interaction.user.id);

		// Someone else's inventory is read-only, or Use would spend yours.
		const own = target.id === interaction.user.id;
		await reply(interaction, inventoryScreen(account, target.username, interaction.user.id, 0, undefined, own));
	},
});
