import { PermissionFlagsBits } from "discord.js";
import { type CommandInput, defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, reply, successEmbed } from "@lib/discord";
import { escapeMarkdown, truncate } from "@lib/format";
import { changeRule, createAutomodRule, listAutomodRules } from "@lib/moderation";
import { AUTOMOD_LIMITS, type AutomodCreate } from "@testify/shared";

async function create(interaction: CommandInput, rule: AutomodCreate): Promise<void> {
	const guild = inGuild(interaction);
	await interaction.deferReply();

	const { name } = await createAutomodRule(guild, rule, `Created by ${interaction.user.username}`);
	await reply(interaction, { embeds: [successEmbed(`AutoMod rule **${escapeMarkdown(name)}** created.`)] });
}

export default defineCommand({
	name: "automod",
	description: "Creates Discord AutoMod rules.",
	category: "settings",
	private: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageGuild],
	botPermissions: [PermissionFlagsBits.ManageGuild],
	subcommands: [
		{
			name: "flagged-words",
			description: "Block profanity, sexual content and slurs.",
			run: (interaction) => create(interaction, { preset: "flagged-words" }),
		},
		{
			name: "spam",
			description: "Block spam messages.",
			run: (interaction) => create(interaction, { preset: "spam" }),
		},
		{
			name: "mention-spam",
			description: "Block messages that mention too many people.",
			options: [
				{
					name: "limit",
					description: "How many mentions to allow in one message.",
					type: "integer",
					required: true,
					min: AUTOMOD_LIMITS.minMentions,
					max: AUTOMOD_LIMITS.maxMentions,
				},
			],
			run: (interaction) =>
				create(interaction, { preset: "mention-spam", limit: interaction.options.getInteger("limit", true) }),
		},
		{
			name: "keyword",
			description: "Block a word or phrase.",
			options: [
				{
					name: "word",
					description: "The word or phrase to block.",
					type: "string",
					required: true,
					maxLength: AUTOMOD_LIMITS.maxKeyword,
				},
			],
			async run(interaction) {
				const word = interaction.options.getString("word", true).trim();
				if (word === "") throw new UserFacingError("Give a word or phrase to block.");
				await create(interaction, { preset: "keyword", word });
			},
		},
		{
			name: "list",
			description: "List the AutoMod rules in this server.",
			async run(interaction, client) {
				const guild = inGuild(interaction);
				const rules = await listAutomodRules(guild, client.user?.id ?? "");

				await reply(interaction, {
					embeds: [
						embed({
							category: "settings",
							title: `AutoMod rules (${String(rules.length)})`,
							description:
								rules
									.map(
										(rule) =>
											`${rule.enabled ? "🟢 On" : "⚪ Off"} · **${escapeMarkdown(rule.name)}** — ${rule.trigger}`,
									)
									.join("\n") || "No rules configured.",
						}),
					],
				});
			},
		},
		{
			name: "delete",
			description: "Deletes one of this server's AutoMod rules.",
			options: [
				{
					name: "rule-id",
					description: "Pick the rule to delete, or paste its ID.",
					type: "string",
					required: true,
					autocomplete: true,
				},
			],
			async run(interaction, client) {
				const guild = inGuild(interaction);
				const ruleId = interaction.options.getString("rule-id", true).trim();

				const rule = await guild.autoModerationRules.fetch(ruleId).catch(() => null);
				if (!rule)
					throw new UserFacingError("No AutoMod rule here has that ID. Pick one from the list that opens as you type.");

				const change = await changeRule(() => rule.delete(`Removed by ${interaction.user.username}`));
				if (change.outcome === "refused") {
					client.logger.warn(
						{ guildId: guild.id, ruleId, creatorId: rule.creatorId, code: change.code, discordMessage: change.message },
						"[AUTOMOD] Discord refused to remove an AutoMod rule, and the code field is its reason. The rule can still be removed in Discord.",
					);
					throw new UserFacingError(
						`Discord would not let me remove **${escapeMarkdown(rule.name)}**. Remove it under **Server Settings → AutoMod** instead.`,
					);
				}
				if (change.outcome === "unavailable") throw new UserFacingError("Discord did not answer. Try again shortly.");
				await reply(interaction, { embeds: [successEmbed(`Deleted AutoMod rule **${escapeMarkdown(rule.name)}**.`)] });
			},
		},
	],

	async autocomplete(interaction, client) {
		const guild = interaction.guild;
		if (guild === null) {
			await interaction.respond([]);
			return;
		}

		const typed = interaction.options.getFocused().trim().toLowerCase();
		const rules = await listAutomodRules(guild, client.user?.id ?? "");

		await interaction.respond(
			rules
				.filter((rule) => rule.name.toLowerCase().includes(typed) || rule.id.startsWith(typed))
				.slice(0, 25)
				.map((rule) => ({ name: truncate(`${rule.name} · ${rule.trigger}`, 100), value: rule.id })),
		);
	},
});
