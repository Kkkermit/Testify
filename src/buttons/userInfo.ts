import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { avatarEmbed, bannerEmbed, userInfoCard, userScreensRow } from "@lib/info";

export default defineButton({
	id: "userinfo",
	ownerOnly: true,

	async run(interaction, { action, args, client }) {
		if (!interaction.isButton()) return;

		const [targetId, viewerId = interaction.user.id] = args;
		if (targetId === undefined) throw new UserFacingError("That button is no longer valid.");

		const target = await client.users.fetch(targetId).catch(() => null);
		if (!target) throw new UserFacingError("Discord no longer knows that account.");

		if (action === "info") {
			const member = await interaction.guild?.members.fetch(targetId).catch(() => null);
			await interaction.update(userInfoCard(target, member ?? null, viewerId));
			return;
		}

		const screen = action === "banner" ? action : "avatar";
		await interaction.update({
			embeds: [screen === "banner" ? await bannerEmbed(target) : avatarEmbed(target)],
			components: [userScreensRow(targetId, screen, viewerId)],
		});
	},
});
