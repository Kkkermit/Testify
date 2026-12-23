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
import { databaseBack } from "@database/connection";
import { getPrefixConfig } from "@database/repositories/prefixRepository";
import { logCommandUse, recordCommandActivity, recordCommandTime, recordPrefixRun, recordRefusal } from "@lib/bot";
import { canReplyWithEmbed, missingToReply, refusalEmbed, replyTemporarily } from "@lib/discord";
import { TimedCache } from "@lib/infra";
import { mentionNoticesAfterCommand, NOTICE_COMMAND, noticeHint } from "@lib/notices";
import { commandIsOff } from "@testify/shared";

/** One direct message a minute for each person and channel, however many commands they type there. */
const told = new TimedCache<unknown>(MINUTE_MS, 1_000);

/** Run where its answer cannot land, a command would act on somebody and say nothing, so whoever typed it is told instead. */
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
			client.logger.debug({ err: toError(error) }, "[PREFIX] Could not say why a command did not run.");
		}),
	);
}

export default defineMessageHandler({
	name: "prefixCommands",
	order: 10,
	// The one handler with somebody waiting on it, who is told the database is away.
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
		if (commandIsOff(client.featuresOff, lowered, args[0]?.toLowerCase())) {
			recordRefusal(client, lowered, "feature_off", "prefix", message.guildId);
			const refusal = say(readerLanguage({ guild: message.guild }), "featureOff", { bot: botName() });
			await replyTemporarily(client, message, refusalEmbed(refusal));
			return true;
		}

		const command = client.commands.get(name);
		if (!command) return;

		client.logger.debug({ command: command.name, user: message.author.id }, "[PREFIX] Running a prefix command.");

		const interaction = new PrefixInteraction(message, command, args);
		await interaction.options.prepare();

		if (!(await databaseBack())) {
			const refusal = say(readerLanguage({ guild: message.guild }), "databaseDown");
			await replyTemporarily(client, message, refusalEmbed(refusal));
			return true;
		}

		let refusal: Awaited<ReturnType<typeof checkCommand>>;
		try {
			refusal = await checkCommand(interaction, command, client);
		} catch (error) {
			await answerFailure(interaction, error, client, command.name, command);
			return true;
		}
		// Asked last, so an attempt at an owner-only command is still refused and kept as one.
		const unanswerable = refusal === null && !canReplyWithEmbed(message);
		if (refusal !== null || unanswerable) {
			const reason = refusal?.reason ?? "bot_lacks";
			recordRefusal(client, command.name, reason, "prefix", message.guildId);
			// Before the answer, which a channel the bot cannot write in refuses, so the attempt is kept whatever Discord says.
			recordCommandActivity(interaction, command, {
				surface: "prefix",
				outcome: "refused",
				reason,
				channelId: message.guild === null ? null : message.channelId,
			});
			// A message cannot be private, so the refusal clears itself rather than staying in the channel.
			if (refusal === null) await explainPrivately(client, message);
			else await replyTemporarily(client, message, refusalEmbed(refusal.failure));
			return true;
		}

		const started = Date.now();
		const { ok, error } = await runCommand(interaction, command, client);
		const durationMs = Date.now() - started;
		recordCommandTime(durationMs, ok);
		logCommandUse(client, interaction, command, {
			surface: "prefix",
			ok,
			durationMs,
			channelId: message.guild === null ? null : message.channelId,
			prefix,
			typed: `${parsed.prefix ?? `@${client.user?.username ?? "mention"} `}${parsed.name}`,
		});
		recordCommandActivity(interaction, command, {
			surface: "prefix",
			outcome: ok ? "ok" : "failed",
			durationMs,
			channelId: message.guild === null ? null : message.channelId,
		});
		recordPrefixRun(client, message, {
			command: command.name,
			subcommand: chosenSubcommand(interaction, command),
			options: givenOptions(interaction, command),
			durationMs,
			ok,
			error,
		});
		// A message cannot be private, so the hint clears itself like a refusal.
		mentionNoticesAfterCommand(message.author.id, client.logger, (unread) =>
			replyTemporarily(client, message, noticeHint(unread, `${prefix}${NOTICE_COMMAND}`)),
		);
		return true;
	},
});
