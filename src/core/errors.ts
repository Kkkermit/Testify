import { randomBytes } from "node:crypto";
import { isNativeError } from "node:util/types";
import {
	type ContextMenuCommandInteraction,
	DiscordAPIError,
	EmbedBuilder,
	MessageFlags,
	RESTJSONErrorCodes,
} from "discord.js";
import { theme } from "@config/theme";
import { type ComponentInteraction } from "@core/button";
import { type TestifyClient } from "@core/client";
import { type Command, type CommandInput, commandWithSubcommand, dispatch, givenOptions } from "@core/command";
import { databaseDown, reportDatabaseDown } from "@core/databaseDown";
import { readerLanguage, say } from "@core/language";
import { scrubSecrets } from "@core/logRing";
import { reportStorageFull } from "@core/storageFull";
import { triageRow } from "@lib/bot/errorTriage.util";
import { logAuthor, loggedOptionsText, loggedUser, loggedUserText, placeFields } from "@lib/bot/logFields.util";
import { measured } from "@lib/bot/shardlens.util";
import { embed } from "@lib/discord/embeds.util";
import { type ActivityOutcome } from "@testify/shared";

/** Anything the bot can answer privately: a command on either surface, a button or form, a right-click action. */
type Answerable = CommandInput | ComponentInteraction | ContextMenuCommandInteraction;

/** Throw this when the user needs to read the message: a bad argument, not enough money, a missing role. */
export class UserFacingError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "UserFacingError";
	}
}

export class ServiceError extends Error {
	constructor(
		readonly service: string,
		override readonly cause: unknown,
		/** The HTTP status the service answered with, when it answered at all. */
		readonly status: number | null = null,
	) {
		super(`${service} is not responding`);
		this.name = "ServiceError";
	}

	get theirs(): boolean {
		return this.status === null || this.status === 429 || this.status >= 500;
	}
}

/** A required setting is missing, so a feature cannot run at all. */
export class SetupError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "SetupError";
	}
}

/** Never throws itself, since it runs inside the handlers that catch everything else. */
export function toError(value: unknown): Error {
	// `isNativeError` knows one thrown inside `/eval`'s own context, whose `Error` is another class.
	if (value instanceof Error || isNativeError(value)) return value;
	if (typeof value !== "object" || value === null) return new Error(String(value));

	try {
		return new Error(JSON.stringify(value));
	} catch {
		// A cycle or a BigInt inside it, which JSON cannot write.
		return new Error(Object.prototype.toString.call(value));
	}
}

function failureEmbed(message: string, title?: string): EmbedBuilder {
	const built = new EmbedBuilder().setColor(theme.colours.error);
	return title === undefined
		? built.setDescription(`${theme.emoji.error} ${message}`)
		: built.setTitle(`${theme.emoji.error} ${title}`).setDescription(message);
}

/** Six characters somebody can read out in a bug report, and that find the failure in the log. */
function errorReference(): string {
	return randomBytes(4).readUInt32BE(0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
}

interface RunOutcome {
	outcome: ActivityOutcome;
	/** Set only for an unexpected failure, which is the one kind written to the log with a reference. */
	reference: string | null;
	/** What the command threw, undefined when it finished. */
	error: unknown;
}

const outcomeOf = (error: unknown): ActivityOutcome => (error instanceof UserFacingError ? "refused" : "failed");

/** Runs a command so the user always gets an answer, and says how it ended. */
export async function runCommand(
	interaction: CommandInput,
	command: Command,
	client: TestifyClient,
): Promise<RunOutcome> {
	try {
		await measured(client, interaction, () => dispatch(interaction, command, client));
		return { outcome: "ok", reference: null, error: undefined };
	} catch (error) {
		const reference = await reportFailure(interaction, error, client, command.name, `\`/${command.name}\``, command);
		return { outcome: outcomeOf(error), reference, error };
	}
}

/** For a failure before the command itself ran, such as in its checks. */
export async function answerFailure(
	interaction: Answerable,
	error: unknown,
	client: TestifyClient,
	label: string,
	command?: Command,
): Promise<void> {
	await reportFailure(interaction, error, client, label, command === undefined ? null : `\`/${label}\``, command);
}

export async function runButton(
	interaction: ComponentInteraction | ContextMenuCommandInteraction,
	handler: () => Promise<void>,
	client: TestifyClient,
	label: string,
): Promise<ActivityOutcome> {
	try {
		await measured(client, interaction, handler);
		return "ok";
	} catch (error) {
		await reportFailure(interaction, error, client, label, null);
		return outcomeOf(error);
	}
}

async function reportFailure(
	interaction: Answerable,
	error: unknown,
	client: TestifyClient,
	label: string,
	what: string | null,
	command?: Command,
): Promise<string | null> {
	if (error instanceof UserFacingError || error instanceof SetupError) {
		if (error instanceof SetupError)
			client.logger.warn({ err: error, command: label }, "[SETUP] A command needs a setting this bot does not have.");
		await tell(interaction, failureEmbed(error.message));
		return null;
	}

	if (error instanceof ServiceError) {
		const context = { err: error, command: label, status: error.status };
		if (error.theirs) client.logger.warn(context, "[SERVICE] An outside service did not answer, so a command failed.");
		else client.logger.error(context, "[SERVICE_ERROR] An outside service refused a request, or its answer changed.");
		await tell(interaction, failureEmbed(say(readerLanguage(interaction), "serviceDown", { service: error.service })));
		return null;
	}

	if (databaseDown(error)) {
		reportDatabaseDown(client.logger, label, error);
		await tell(interaction, failureEmbed(say(readerLanguage(interaction), "databaseDown")));
		return null;
	}

	if (reportStorageFull(client.logger, label, error)) {
		await tell(interaction, failureEmbed(say(readerLanguage(interaction), "storageFull")));
		return null;
	}

	// Discord has already told them, and nothing sent now can reach them.
	if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownInteraction) {
		client.logger.warn(
			{ command: label, user: interaction.user.id, guild: interaction.guildId },
			"[COMMAND] Discord closed an interaction before it was answered. The bot or the network was slow.",
		);
		return null;
	}

	const reference = errorReference();
	client.logger.error(
		{ err: toError(error), command: label, reference, user: interaction.user.id, guild: interaction.guildId },
		"[COMMAND_ERROR] A command failed.",
	);
	await postToErrorChannel(client, { label, reference, interaction, error: toError(error), command });
	const language = readerLanguage(interaction);
	const doing = what === null ? say(language, "failureDoing") : say(language, "failureRunning", { command: what });
	await tell(
		interaction,
		failureEmbed(say(language, "failure", { what: doing, reference }), say(language, "failureTitle")),
	);
	return reference;
}

/** Somewhere only the person who asked can see: never over a public reply, and never over a button's message. */
async function tell(interaction: Answerable, embed: EmbedBuilder): Promise<void> {
	const privately = { embeds: [embed], flags: MessageFlags.Ephemeral } as const;

	try {
		if ("replyBriefly" in interaction && typeof interaction.replyBriefly === "function") {
			await interaction.replyBriefly(embed);
		} else if (!interaction.deferred && !interaction.replied) {
			await interaction.reply(privately);
		} else if (interaction.deferred && interaction.ephemeral === true) {
			await interaction.editReply({ embeds: [embed] });
		} else {
			// A public "thinking…" would show the error to the channel, so it goes; a button's update keeps its message.
			if (interaction.deferred && interaction.ephemeral === false) await interaction.deleteReply?.();
			await interaction.followUp(privately);
		}
	} catch {
		// The interaction expired or was already answered elsewhere, so there is nobody left to tell.
	}
}

interface FailureReport {
	label: string;
	reference: string;
	interaction: Answerable;
	error: Error;
	command: Command | undefined;
}

/** What the operator's error channel shows for one failure: what ran, for whom, where, and the stack. */
function errorLogEmbed(report: FailureReport): EmbedBuilder {
	const { interaction, error, command } = report;
	const user = loggedUser(interaction.user);

	let title = `Button failed · ${report.label}`;
	const fields = [
		{ name: "Reference", value: `\`${report.reference}\``, inline: true },
		{ name: "User", value: loggedUserText(user), inline: true },
		...placeFields(interaction),
	];

	// Only `runCommand` passes a command, and it only ever has a command's input.
	if (command !== undefined) {
		const input = interaction as CommandInput;
		title = `Command failed · /${commandWithSubcommand(input, command)}`;

		const options = givenOptions(input, command);
		if (options.length > 0) fields.push({ name: "Options", value: loggedOptionsText(options), inline: false });
	} else if ("targetId" in interaction) {
		title = `Right-click action failed · ${report.label}`;
	} else if ("customId" in interaction) {
		fields.push({ name: "Custom ID", value: `\`${interaction.customId}\``, inline: false });
	}

	fields.push({
		name: "Stack",
		value: `\`\`\`\n${scrubSecrets(error.stack ?? error.message).slice(0, 1_000)}\n\`\`\``,
		inline: false,
	});

	return embed({
		colour: theme.colours.error,
		author: logAuthor(user),
		title: `${theme.emoji.error} ${title}`,
		description: `**${error.name}:** ${scrubSecrets(error.message).slice(0, 500)}`,
		fields,
		thumbnail: user.avatarUrl,
		footer: `Reference ${report.reference}`,
	});
}

async function postToErrorChannel(client: TestifyClient, report: FailureReport): Promise<void> {
	const channelId = client.env.CHANNEL_ERROR_LOG;
	if (!channelId) return;

	try {
		const channel = await client.channels.fetch(channelId);
		if (!channel?.isTextBased() || !channel.isSendable()) return;

		await channel.send({
			embeds: [errorLogEmbed(report)],
			components: [triageRow(null)],
			allowedMentions: { parse: [] },
		});
	} catch (reportError) {
		client.logger.warn(
			{ err: toError(reportError) },
			"[ERROR_CHANNEL] Could not post to the error channel. Check the bot can send messages and embeds there.",
		);
	}
}
