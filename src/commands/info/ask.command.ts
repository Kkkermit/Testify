import { instanceConfig } from "@config/instance";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { getPrefix } from "@database/repositories/prefixRepository";
import { dashboardLink, dashboardUrl } from "@lib/bot";
import { reply } from "@lib/discord";
import {
	choiceName,
	countAnswer,
	type SupportContext,
	type SupportDesk,
	suggestionName,
	supportContext,
	supportDesk,
	supportScreen,
} from "@lib/support";
import { SUPPORT_LIMITS, supportQuestion, type SupportReply, type SupportWay } from "@testify/shared";

/** An autocomplete choice's value is capped at 100 characters, so a longer question could not survive being picked. */
const QUESTION_MAX = 100;
/** A picked suggestion arrives as this plus the article's id, rather than as a question to search. */
const ARTICLE_CHOICE = "article:";
const CHOICES_MAX = 25;

export default defineCommand({
	name: "ask",
	description: "Answers questions about the bot, its dashboard, and setting it up.",
	category: "info",
	private: true,
	aliases: ["support", "faq"],
	cooldown: 5_000,
	options: [
		{
			name: "question",
			description: "What you want to know. Pick a suggestion or type your own.",
			type: "string",
			required: true,
			maxLength: QUESTION_MAX,
			autocomplete: true,
			// The privacy notice promises a question is never kept.
			unlogged: true,
			takesLinks: true,
		},
	],

	async run(interaction, client) {
		const parsed = supportQuestion.safeParse({ question: interaction.options.getString("question", true) });
		if (!parsed.success) {
			throw new UserFacingError(
				`Ask in ${String(SUPPORT_LIMITS.questionMin)} to ${String(QUESTION_MAX)} characters of plain text.`,
			);
		}

		// Matching can call out to a model, which may take longer than Discord waits for a first reply.
		await interaction.deferReply();

		const prefix = interaction.guild === null ? instanceConfig().defaultPrefix : await getPrefix(interaction.guild.id);
		const help = supportContext(prefix);
		const desk = supportDesk(client);
		const { question } = parsed.data;

		const { reply: answer, by } = question.startsWith(ARTICLE_CHOICE)
			? picked(desk, question.slice(ARTICLE_CHOICE.length), help)
			: await desk.answer(question, help);
		countAnswer(client, "discord", answer, by, interaction.guildId);

		await reply(
			interaction,
			supportScreen(answer, {
				bot: help.bot,
				ownerId: interaction.user.id,
				dashboard: dashboardUrl(client.env),
				helpPage: dashboardLink(client.env, "/help"),
				supportServer: instanceConfig().supportServer,
			}),
		);
	},

	async autocomplete(interaction, client) {
		const typed = interaction.options.getFocused().slice(0, QUESTION_MAX);
		const links = supportDesk(client).suggest(typed, supportContext(instanceConfig().defaultPrefix), CHOICES_MAX);
		const choices = links.map((link) => ({ name: suggestionName(link), value: `${ARTICLE_CHOICE}${link.id}` }));

		// First, so pressing Enter asks exactly what was typed rather than opening the top suggestion.
		if (typed.trim().length >= SUPPORT_LIMITS.questionMin) {
			choices.unshift({ name: choiceName(`🔎 Ask: ${typed.trim()}`), value: typed.trim() });
		}

		await interaction.respond(choices.slice(0, CHOICES_MAX));
	},
});

/** A suggestion picked from the menu opens its article without a search. */
function picked(desk: SupportDesk, id: string, help: SupportContext): { reply: SupportReply; by: SupportWay } {
	return { reply: { answer: desk.article(id, help), related: desk.relatedTo(id, help) }, by: "picked" };
}
