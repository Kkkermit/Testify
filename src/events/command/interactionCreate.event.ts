import {
	type ChatInputCommandInteraction,
	type ContextMenuCommandInteraction,
	DiscordAPIError,
	Events,
	type Interaction,
	type MessageComponentInteraction,
	MessageFlags,
	type ModalSubmitInteraction,
	RESTJSONErrorCodes,
} from "discord.js";
import { botName } from "@core/brand";
import { parseCustomId } from "@core/button";
import { checkCommand, checkContextMenu, missingPermissions } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { runButton, runCommand, toError } from "@core/errors";
import { defineEvent } from "@core/event";
import { readerLanguage, say } from "@core/language";
import {
	logCommandUse,
	measured,
	recordCommandActivity,
	recordCommandTime,
	recordComponentActivity,
	recordMenuActivity,
	recordRefusal,
} from "@lib/bot";
import { errorEmbed, refusalEmbed } from "@lib/discord";
import { mentionNoticesAfterCommand, NOTICE_COMMAND, noticeHint } from "@lib/notices";
import { commandIsOff, partIsOff } from "@testify/shared";

type Answerable =
	ChatInputCommandInteraction | ContextMenuCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction;

/** A switched-off feature's button, command or action can still arrive from an old message or Discord's cached menu. */
async function refuseSwitchedOff(interaction: Answerable): Promise<void> {
	await interaction.reply({
		embeds: [refusalEmbed(say(readerLanguage(interaction), "featureOff", { bot: botName() }))],
		flags: MessageFlags.Ephemeral,
	});
}

async function runContextMenu(client: TestifyClient, interaction: ContextMenuCommandInteraction): Promise<void> {
	const menu = client.contextMenus.get(interaction.commandName);
	if (!menu) {
		if (partIsOff(client.featuresOff, "menus", interaction.commandName)) await refuseSwitchedOff(interaction);
		return;
	}
	if (!interaction.inCachedGuild()) return;

	const refusal = await checkContextMenu(client, interaction, menu);
	if (refusal !== null) {
		await interaction.reply({ embeds: [refusalEmbed(refusal)], flags: MessageFlags.Ephemeral });
		return;
	}

	const started = Date.now();
	const ok = await runButton(
		interaction,
		async () => {
			if (menu.type === "user" && interaction.isUserContextMenuCommand()) await menu.run(interaction, client);
			if (menu.type === "message" && interaction.isMessageContextMenuCommand()) await menu.run(interaction, client);
		},
		client,
		menu.name,
	);
	recordMenuActivity(interaction, { ok, durationMs: Date.now() - started });
}

/** The only `interactionCreate` listener. */
export default defineEvent({
	name: Events.InteractionCreate,
	async run(client, interaction: Interaction) {
		if (interaction.isAutocomplete()) {
			const command = client.commands.get(interaction.commandName);
			if (!command?.autocomplete) return;

			try {
				// A suggestion shows what the command would, such as a member's warnings, so it asks the same permission.
				const chosen = interaction.options.getSubcommand(false);
				const subcommand = command.subcommands?.find((candidate) => candidate.name === chosen);
				if (missingPermissions(interaction, command, subcommand).length > 0) {
					await interaction.respond([]);
					return;
				}

				await measured(client, interaction, async () => {
					await command.autocomplete?.(interaction, client);
				});
			} catch (error) {
				const name = command.name;

				// Discord drops a keystroke's interaction when the next one arrives, so an answer crossing it is routine.
				if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownInteraction) {
					const ageMs = Date.now() - interaction.createdTimestamp;
					client.logger.trace(
						{ command: name, ageMs },
						"[AUTOCOMPLETE] Answered an interaction that had already expired.",
					);
				} else {
					client.logger.error({ err: toError(error), command: name }, "[AUTOCOMPLETE_ERROR] An autocomplete failed.");
				}
			}
			return;
		}

		if (interaction.isChatInputCommand()) {
			const command = client.commands.get(interaction.commandName);
			const subcommand = interaction.options.getSubcommand(false);
			if (commandIsOff(client.featuresOff, interaction.commandName, subcommand)) {
				recordRefusal(client, interaction.commandName, "feature_off", "slash", interaction.guildId);
				await refuseSwitchedOff(interaction);
				return;
			}
			if (!command) {
				client.logger.warn(
					{ command: interaction.commandName },
					"[COMMAND] Received a slash command the bot does not have. Reload Discord if it was removed.",
				);
				return;
			}

			const refusal = await checkCommand(interaction, command, client);
			if (refusal !== null) {
				recordRefusal(client, command.name, refusal.reason, "slash", interaction.guildId);
				// Before the answer, which an expired interaction refuses, so the attempt is kept whatever Discord says.
				recordCommandActivity(interaction, command, {
					surface: "slash",
					outcome: "refused",
					reason: refusal.reason,
					channelId: interaction.channelId,
				});
				await interaction.reply({ embeds: [refusalEmbed(refusal.failure)], flags: MessageFlags.Ephemeral });
				return;
			}

			const started = Date.now();
			const { ok } = await runCommand(interaction, command, client);
			const durationMs = Date.now() - started;
			recordCommandTime(durationMs, ok);
			logCommandUse(client, interaction, command, {
				surface: "slash",
				ok,
				durationMs,
				channelId: interaction.channelId,
			});
			recordCommandActivity(interaction, command, {
				surface: "slash",
				outcome: ok ? "ok" : "failed",
				durationMs,
				channelId: interaction.channelId,
			});
			mentionNoticesAfterCommand(interaction.user.id, client.logger, (unread) =>
				interaction.followUp({ embeds: [noticeHint(unread, `/${NOTICE_COMMAND}`)], flags: MessageFlags.Ephemeral }),
			);
			return;
		}

		if (interaction.isContextMenuCommand()) {
			await runContextMenu(client, interaction);
			return;
		}

		if (!interaction.isMessageComponent() && !interaction.isModalSubmit()) return;

		const { id, action, args } = parseCustomId(interaction.customId);
		const button = client.buttons.get(id);
		if (!button) {
			if (partIsOff(client.featuresOff, "buttons", id)) await refuseSwitchedOff(interaction);
			return;
		}

		if (button.ownerOnly === true && args.at(-1) !== interaction.user.id) {
			await interaction.reply({
				embeds: [errorEmbed(say(readerLanguage(interaction), "notYours"))],
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const started = Date.now();
		const ok = await runButton(interaction, () => button.run(interaction, { client, action, args }), client, id);
		recordComponentActivity(interaction, { id, action, ok, durationMs: Date.now() - started });
	},
});
