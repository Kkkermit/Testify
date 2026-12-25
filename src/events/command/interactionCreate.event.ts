import {
	type ContextMenuCommandInteraction,
	DiscordAPIError,
	Events,
	type Interaction,
	MessageFlags,
	type RepliableInteraction,
	RESTJSONErrorCodes,
} from "discord.js";
import { botName } from "@core/brand";
import { parseCustomId } from "@core/button";
import { checkCommand, checkContextMenu, missingPermissions } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { answerFailure, runButton, runCommand, toError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { defineEvent } from "@core/event";
import { readerLanguage, say } from "@core/language";
import { databaseBack } from "@database/connection";
import {
	logCommandUse,
	measured,
	recordCommandActivity,
	recordCommandTime,
	recordComponentActivity,
	recordMenuActivity,
	recordRefusal,
} from "@lib/bot";
import { refusalEmbed } from "@lib/discord";
import { mentionNoticesAfterCommand, NOTICE_COMMAND, noticeHint } from "@lib/notices";
import { commandIsOff, partIsOff } from "@testify/shared";

type Answerable = RepliableInteraction | ContextMenuCommandInteraction;

async function refuse(interaction: Answerable, refusal: Parameters<typeof refusalEmbed>[0]): Promise<void> {
	await interaction.reply({ embeds: [refusalEmbed(refusal)], flags: MessageFlags.Ephemeral });
}

/** A switched-off feature's button, command or action can still arrive from an old message or Discord's cached menu. */
async function refuseSwitchedOff(interaction: Answerable): Promise<void> {
	await refuse(interaction, say(readerLanguage(interaction), "featureOff", { bot: botName() }));
}

async function refuseWithoutDatabase(interaction: Interaction): Promise<void> {
	if (interaction.isAutocomplete()) await interaction.respond([]);
	else if (interaction.isRepliable()) await refuse(interaction, say(readerLanguage(interaction), "databaseDown"));
}

async function runContextMenu(client: TestifyClient, interaction: ContextMenuCommandInteraction): Promise<void> {
	const menu = client.contextMenus.get(interaction.commandName);
	if (!menu) {
		if (partIsOff(client.featuresOff, "menus", interaction.commandName)) await refuseSwitchedOff(interaction);
		return;
	}
	if (!interaction.inCachedGuild()) return;

	let refusal: Awaited<ReturnType<typeof checkContextMenu>>;
	try {
		refusal = await checkContextMenu(client, interaction, menu);
	} catch (error) {
		await answerFailure(interaction, error, client, menu.name);
		return;
	}
	if (refusal !== null) {
		await refuse(interaction, refusal);
		return;
	}

	const started = Date.now();
	const outcome = await runButton(
		interaction,
		async () => {
			if (menu.type === "user" && interaction.isUserContextMenuCommand()) await menu.run(interaction, client);
			if (menu.type === "message" && interaction.isMessageContextMenuCommand()) await menu.run(interaction, client);
		},
		client,
		menu.name,
	);
	recordMenuActivity(interaction, { outcome, durationMs: Date.now() - started });
}

const autocompleteFailures = new ErrorThrottle();

/** The only `interactionCreate` listener. */
export default defineEvent({
	name: Events.InteractionCreate,
	async run(client, interaction: Interaction) {
		if (!(await databaseBack())) {
			await refuseWithoutDatabase(interaction);
			return;
		}

		if (interaction.isAutocomplete()) {
			const command = client.commands.get(interaction.commandName);
			if (!command?.autocomplete) return;

			try {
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
				} else if (!reportDatabaseTrouble(client.logger, "AUTOCOMPLETE", error)) {
					// Every keystroke asks again, so one broken lookup would write a line a letter.
					const repeated = autocompleteFailures.repeats(name);
					if (repeated !== null) {
						client.logger.error(
							{ command: name, guildId: interaction.guildId, ...repeated, err: toError(error) },
							`[AUTOCOMPLETE_ERROR] The suggestions for /${name} failed.`,
						);
					}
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

			let refusal: Awaited<ReturnType<typeof checkCommand>>;
			try {
				refusal = await checkCommand(interaction, command, client);
			} catch (error) {
				await answerFailure(interaction, error, client, command.name, command);
				return;
			}
			if (refusal !== null) {
				recordRefusal(client, command.name, refusal.reason, "slash", interaction.guildId);
				// Before the answer, which an expired interaction refuses, so the attempt is kept whatever Discord says.
				recordCommandActivity(interaction, command, {
					surface: "slash",
					outcome: "refused",
					reason: refusal.reason,
					channelId: interaction.channelId,
				});
				await refuse(interaction, refusal.failure);
				return;
			}

			const { outcome, reference, durationMs } = await runCommand(interaction, command, client);
			recordCommandTime(durationMs, outcome !== "failed");
			logCommandUse(client, interaction, command, {
				surface: "slash",
				outcome,
				reference,
				durationMs,
				channelId: interaction.channelId,
			});
			recordCommandActivity(interaction, command, {
				surface: "slash",
				outcome,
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
			await refuse(interaction, say(readerLanguage(interaction), "notYours"));
			return;
		}

		const started = Date.now();
		const outcome = await runButton(interaction, () => button.run(interaction, { client, action, args }), client, id);
		recordComponentActivity(interaction, { id, action, outcome, durationMs: Date.now() - started });
	},
});
