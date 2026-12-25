import { instanceConfig } from "@config/instance";
import { defineButton } from "@core/button";
import { getPrefix } from "@database/repositories/prefixRepository";
import { dashboardLink, dashboardUrl } from "@lib/bot";
import { SUPPORT_PANEL_ID, supportContext, supportDesk, supportScreen } from "@lib/support";

export default defineButton({
	id: SUPPORT_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (!interaction.isButton() || context.action !== "open") return;

		const [articleId = ""] = context.args;
		const prefix = interaction.guild === null ? instanceConfig().defaultPrefix : await getPrefix(interaction.guild.id);
		const help = supportContext(prefix);
		const desk = supportDesk(context.client);

		await interaction.update(
			supportScreen(
				{ answer: desk.article(articleId, help), related: desk.relatedTo(articleId, help) },
				{
					bot: help.bot,
					ownerId: interaction.user.id,
					dashboard: dashboardUrl(context.client.env),
					helpPage: dashboardLink(context.client.env, "/help"),
					supportServer: instanceConfig().supportServer,
				},
			),
		);
	},
});
