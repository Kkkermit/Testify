import { type Message } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { checkCommand } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { chosenSubcommand, givenOptions } from "@core/command";
import { answerFailure, runCommand, toError } from "@core/errors";
import { permissionList, readerLanguage, say } from "@core/language";
import { defineMessageHandler } from "@core/message";
import { parseMessage, PrefixInteraction } from "@core/prefix";
import { because, needsPermissions, type Why } from "@core/why";
import { databaseLost } from "@database/connection";
import { getPrefixConfig } from "@database/repositories/prefixRepository";
import {
	logCommandUse,
	recordAbsentCommand,
	recordCommandActivity,
	recordCommandTime,
	recordPrefixRun,
	recordRefusal,
} from "@lib/bot";
import { canReplyWithEmbed, missingToReply, refusalEmbed, replyTemporarily } from "@lib/discord";
import { TimedCache } from "@lib/infra";
import { mentionNoticesAfterCommand, NOTICE_COMMAND, noticeHint } from "@lib/notices";
import { commandIsOff } from "@testify/shared";

const told = new TimedCache<unknown>(MINUTE_MS, 1_000);

async function explainPrivately(client: TestifyClient, message: Message): Promise<void> {
	if (!message.inGuild()) return;
	const { author, channel } = message;
	const missing = missingToReply(channel);
	if (missing.length === 0) return;

	const language = readerLanguage({ guild: message.guild });
	const permissions = permissionList(language, missing);
	const reason = say(language, "cannotAnswerIn", { channel: channel.toString(), permissions });
	await told.get(`${channel.id}:${author.id}`, () =>
		author.send({ embeds: [refusalEmbed(reason)] }).catch((error: unknown) => {
			client.logger.debug(
				{ err: toError(error) },
				"[PREFIX] Could not say in a direct message why a command did not run. Theirs may be closed.",
			);
		}),
	);
}

/** Why a command that may run does not, when there is nowhere to answer it. */
function unanswerable(message: Message): Why {
	return because(
		"bot_lacks",
		message.inGuild() ? needsPermissions(missingToReply(message.channel), message.channel) : null,
	);
}

export default defineMessageHandler({
	name: "prefixCommands",
	order: 10,
	withoutDatabase: true,
	async run(message, client) {
		const botId = client.user?.id;
		if (botId === undefined) return;

		// A direct message has no server to have configured anything.
		const config =
			message.guild === null
				? { prefix: instanceConfig().defaultPrefix, isEnabled: true }
				: await getPrefixConfig(message.guild.id);

		if (!config.isEnabled) return;

		const prefix = config.prefix;
		const parsed = parseMessage(message.content, prefix, botId);
		if (parsed === null) return;

		// An alias can point at a subcommand, whose name goes back on the front of the arguments.
		const [name = parsed.name, subcommand] = (client.aliases.get(parsed.name) ?? parsed.name).split(" ");
		const args = subcommand === undefined ? parsed.args : [subcommand, ...parsed.args];

		// `commandIsOff` matches only a name a feature declares, so what is counted is never free text.
		const lowered = name.toLowerCase();
		const channelId = message.guild === null ? null : message.channelId;
		const chosen = (subcommand ?? parsed.args[0]?.value)?.toLowerCase();
		if (commandIsOff(client.featuresOff, lowered, chosen)) {
			recordRefusal(client, lowered, "feature_off", "prefix", message.guildId);
			recordAbsentCommand(
				{ user: message.author, guildId: message.guildId },
				{
					outcome: "refused",
					why: because("feature_off"),
					surface: "prefix",
					// Off by its subcommand alone, which is then one a feature declares too.
					name: commandIsOff(client.featuresOff, lowered) ? lowered : `${lowered} ${chosen ?? ""}`,
					channelId,
				},
			);
			const refusal = say(readerLanguage({ guild: message.guild }), "featureOff", { bot: botName() });
			await replyTemporarily(client, message, refusalEmbed(refusal));
			return true;
		}

		const command = client.commands.get(name);
		if (!command) return;

		client.logger.debug({ command: command.name, userId: message.author.id }, "[PREFIX] Running a prefix command.");

		const interaction = new PrefixInteraction(message, command, args);
		if (databaseLost()) {
			recordCommandActivity(interaction, command, {
				outcome: "failed",
				why: because("database_down"),
				surface: "prefix",
				channelId,
			});
			const refusal = say(readerLanguage({ guild: message.guild }), "databaseDown");
			await replyTemporarily(client, message, refusalEmbed(refusal));
			return true;
		}

		await interaction.options.prepare();

		let refusal: Awaited<ReturnType<typeof checkCommand>>;
		try {
			refusal = await checkCommand(interaction, command, client);
		} catch (error) {
			const ending = await answerFailure(interaction, error, client, command.name, command);
			recordCommandActivity(interaction, command, { ...ending, surface: "prefix", channelId });
			return true;
		}
		// Asked last, so an attempt at an owner-only command is still refused and kept as one.
		const unheard = refusal === null && command.opensChannel !== true && !canReplyWithEmbed(message);
		if (refusal !== null || unheard) {
			recordRefusal(client, command.name, refusal?.reason ?? "bot_lacks", "prefix", message.guildId);
			// Before the answer, which a channel the bot cannot write in refuses, so the attempt is kept whatever Discord says.
			recordCommandActivity(interaction, command, {
				surface: "prefix",
				outcome: "refused",
				why: refusal === null ? unanswerable(message) : because(refusal.reason, refusal.detail),
				channelId,
			});
			// A message cannot be private, so the refusal clears itself rather than staying in the channel.
			if (refusal === null) await explainPrivately(client, message);
			else await replyTemporarily(client, message, refusalEmbed(refusal.failure));
			return true;
		}

		const { outcome, why, error, durationMs } = await runCommand(interaction, command, client);
		recordCommandTime(durationMs, outcome !== "failed");
		const run = { surface: "prefix", outcome, why, durationMs, channelId } as const;
		logCommandUse(client, interaction, command, {
			...run,
			prefix,
			typed: `${parsed.prefix ?? `@${client.user?.username ?? "mention"} `}${parsed.name}`,
		});
		recordCommandActivity(interaction, command, run);
		recordPrefixRun(client, message, {
			command: command.name,
			subcommand: chosenSubcommand(interaction, command),
			options: givenOptions(interaction, command),
			durationMs,
			ok: outcome === "ok",
			error,
		});
		// A message cannot be private, so the hint clears itself like a refusal.
		mentionNoticesAfterCommand(message.author.id, client.logger, (unread) =>
			replyTemporarily(client, message, noticeHint(unread, `${prefix}${NOTICE_COMMAND}`)),
		);
		return true;
	},
});
