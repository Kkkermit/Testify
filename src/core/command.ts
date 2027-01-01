import {
	type APIInteractionGuildMember,
	type AutocompleteInteraction,
	type Client,
	type EmbedBuilder,
	type Guild,
	type GuildBasedChannel,
	type GuildMember,
	type GuildTextBasedChannel,
	InteractionContextType,
	type InteractionEditReplyOptions,
	type InteractionReplyOptions,
	MessageFlags,
	MessageFlagsBitField,
	type MessageFlagsResolvable,
	PermissionFlagsBits,
	type PermissionResolvable,
	PermissionsBitField,
	type Role,
	type SlashCommandAttachmentOption,
	type SlashCommandBooleanOption,
	SlashCommandBuilder,
	type SlashCommandChannelOption,
	type SlashCommandIntegerOption,
	type SlashCommandNumberOption,
	type SlashCommandRoleOption,
	type SlashCommandStringOption,
	type SlashCommandUserOption,
	type SlashCommandOptionsOnlyBuilder,
	type SlashCommandSubcommandsOnlyBuilder,
	type TextBasedChannel,
	type User,
} from "discord.js";
import { type Category } from "@config/categories";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { memberMissingToPost } from "@lib/discord/channels.util";

export interface CommandInput {
	/** The interaction's id, or the id of the message that ran a prefix command. */
	readonly id?: string;
	readonly user: User;
	readonly member: GuildMember | APIInteractionGuildMember | null;
	/** What the member may do in the channel it ran in, channel overrides included; a slash command has Discord's own. */
	readonly memberPermissions?: Readonly<PermissionsBitField> | null;
	readonly guild: Guild | null;
	readonly guildId: string | null;
	readonly channel: TextBasedChannel | null;
	readonly client: Client;
	readonly commandName: string;
	/** The reader's own Discord language, which only an interaction carries; a prefix command has none. */
	readonly locale?: string;
	readonly deferred: boolean;
	readonly replied: boolean;

	readonly options: CommandInputOptions;

	deferReply(options?: { flags?: unknown }): Promise<unknown>;
	reply(options: InteractionReplyOptions): Promise<unknown>;
	editReply(options: InteractionEditReplyOptions | string): Promise<unknown>;
	followUp(options: InteractionReplyOptions): Promise<unknown>;
	fetchReply(): Promise<{ id: string }>;

	/** Null until a reply is deferred, and still null after a button's deferred update. */
	readonly ephemeral?: boolean | null;
	deleteReply?(): Promise<unknown>;
	/** A message cannot be private, so a prefix command's version of one deletes itself instead. */
	replyBriefly?(embed: EmbedBuilder): Promise<unknown>;
	tidyAway?(): void;
}

/** Number parsing and the required check, worded the same for every surface that reads options from text. */
export abstract class OptionReader {
	protected abstract raw(name: string): string | number | boolean | undefined;
	protected abstract declaration(name: string): CommandOption | undefined;

	protected number(name: string, valid: (value: number) => boolean): number | null {
		const raw = this.raw(name);
		if (raw === undefined) return null;

		const parsed = Number(raw);
		if (!valid(parsed)) throw new UserFacingError(`\`${name}\` has to be a number.`);
		// Discord takes nothing past 2^53 for either type, whatever the option's own bounds.
		if (Math.abs(parsed) > Number.MAX_SAFE_INTEGER) throw new UserFacingError(`\`${name}\` is too large.`);

		return this.withinDeclaration(name, parsed);
	}

	protected text(name: string): string | null {
		const raw = this.raw(name);
		if (raw === undefined || String(raw).trim() === "") return null;
		return this.withinDeclaration(name, String(raw));
	}

	/** Discord refuses a slash command's value outside its declaration; nothing else does, so this does. */
	private withinDeclaration<T extends string | number>(name: string, value: T): T {
		const option = this.declaration(name);
		if (option === undefined) return value;

		if (option.choices !== undefined && option.choices.length > 0) {
			const typed = typeof value === "string" ? value.toLowerCase() : value;
			const choice = option.choices.find((one) =>
				typeof one.value === "string" ? one.value.toLowerCase() === typed : one.value === typed,
			);
			if (choice === undefined) {
				const listed = option.choices.map((one) => `\`${String(one.value)}\``).join(", ");
				throw new UserFacingError(`\`${name}\` has to be one of ${listed}.`);
			}
			return choice.value as T;
		}

		if (typeof value === "number") {
			if (option.min !== undefined && value < option.min) {
				throw new UserFacingError(`\`${name}\` has to be at least ${String(option.min)}.`);
			}
			if (option.max !== undefined && value > option.max) {
				throw new UserFacingError(`\`${name}\` has to be ${String(option.max)} or less.`);
			}
		} else if (option.maxLength !== undefined && value.length > option.maxLength) {
			throw new UserFacingError(`\`${name}\` can be ${String(option.maxLength)} characters at most.`);
		}

		return value;
	}

	protected found<T>(name: string, value: T | null | undefined): T {
		if (value !== null && value !== undefined) return value;
		throw new UserFacingError(`I could not find the \`${name}\` you gave. Use a mention or an ID.`);
	}

	protected require<T>(name: string, value: T | null, required: boolean | undefined): T {
		if (value === null && required === true) throw new UserFacingError(`You need to give me \`${name}\`.`);
		return value as T;
	}
}

export interface CommandInputOptions {
	getSubcommand(required?: boolean): string;
	getString(name: string, required: true): string;
	getString(name: string, required?: boolean): string | null;
	getInteger(name: string, required: true): number;
	getInteger(name: string, required?: boolean): number | null;
	getNumber(name: string, required: true): number;
	getNumber(name: string, required?: boolean): number | null;
	getBoolean(name: string, required: true): boolean;
	getBoolean(name: string, required?: boolean): boolean | null;
	getUser(name: string, required: true): User;
	getUser(name: string, required?: boolean): User | null;
	getChannel(name: string, required: true): { id: string; name: string | null };
	getChannel(name: string, required?: boolean): { id: string; name: string | null } | null;
	getRole(name: string, required: true): { id: string; name: string };
	getRole(name: string, required?: boolean): { id: string; name: string } | null;
	getAttachment(name: string, required: true): CommandAttachment;
	getAttachment(name: string, required?: boolean): CommandAttachment | null;
}

/** The fields of discord.js's `Attachment` both surfaces can supply. */
export interface CommandAttachment {
	url: string;
	name: string;
	size: number;
	contentType: string | null;
	width: number | null;
	height: number | null;
}

export interface CommandOption {
	name: string;
	description: string;
	type: "string" | "integer" | "number" | "boolean" | "user" | "channel" | "role" | "attachment";
	required?: boolean;
	choices?: { name: string; value: string | number }[];
	autocomplete?: boolean;
	min?: number;
	max?: number;
	maxLength?: number;
	/** Named in the operator's logs, but its value never is. */
	unlogged?: boolean;
	/** Taken even where the server removes links. */
	takesLinks?: boolean;
}

export interface Subcommand {
	name: string;
	description: string;
	options?: CommandOption[];
	/** Extra permissions this one subcommand needs, for a command whose other subcommands anybody may run. */
	permissions?: PermissionResolvable[];
	/** Prefix-only short forms, so `t?meme` still works after `/lookup meme`. */
	aliases?: string[];
	/** Only the person who ran it sees the answer. */
	private?: boolean;
	run(interaction: CommandInput, client: TestifyClient): Promise<void>;
}

export interface Command {
	name: string;
	description: string;
	category: Category;

	options?: CommandOption[];
	subcommands?: Subcommand[];

	aliases?: string[];

	permissions?: PermissionResolvable[];
	botPermissions?: PermissionResolvable[];
	/** Milliseconds a user must wait between uses. */
	cooldown?: number;
	guildOnly?: boolean;
	ownerOnly?: boolean;
	nsfw?: boolean;
	private?: boolean;
	/** Runs by prefix even where the bot may not write, being what lets it write there again. */
	opensChannel?: boolean;

	/** Optional when the command is nothing but subcommands. */
	run?(interaction: CommandInput, client: TestifyClient): Promise<void>;
	autocomplete?(interaction: AutocompleteInteraction, client: TestifyClient): Promise<void>;
}

export function defineCommand(command: Command): Command {
	return command;
}

export function subcommandsOf(command: Command): Subcommand[] {
	return command.subcommands ?? [];
}

export function asSubcommand(command: Command, aliases: string[] = []): Subcommand {
	if (command.subcommands?.length) {
		throw new Error(`${command.name} already has subcommands, and Discord only allows one level of nesting.`);
	}
	if (!command.run) throw new Error(`${command.name} has no run function to fold in.`);

	return {
		name: command.name,
		description: command.description,
		...(command.options ? { options: command.options } : {}),
		aliases: [command.name, ...(command.aliases ?? []), ...aliases],
		...(command.private === true ? { private: true } : {}),
		run: async (interaction, client) => command.run?.(interaction, client),
	};
}

function withEphemeral<T extends { flags?: unknown }>(options: T | undefined): T {
	const flags = new MessageFlagsBitField((options?.flags ?? 0) as MessageFlagsResolvable);
	return { ...options, flags: flags.add(MessageFlags.Ephemeral).bitfield } as T;
}

function privately(interaction: CommandInput): CommandInput {
	if (interaction.tidyAway !== undefined) {
		interaction.tidyAway();
		return interaction;
	}

	return new Proxy(interaction, {
		get(target, property) {
			if (property === "reply") return (options: InteractionReplyOptions) => target.reply(withEphemeral(options));
			if (property === "followUp") return (options: InteractionReplyOptions) => target.followUp(withEphemeral(options));
			if (property === "deferReply") {
				return (options?: { flags?: unknown }) => target.deferReply(withEphemeral(options));
			}

			const value: unknown = Reflect.get(target, property, target);
			return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
		},
	});
}

/** An option a run was given, in plain words; `value` is null for one marked `unlogged`. */
export interface GivenOption {
	name: string;
	value: string | null;
}

function readOption(options: CommandInputOptions, option: CommandOption): string | null {
	const { name } = option;

	switch (option.type) {
		case "string":
			return options.getString(name);
		case "integer": {
			const value = options.getInteger(name);
			return value === null ? null : String(value);
		}
		case "number": {
			const value = options.getNumber(name);
			return value === null ? null : String(value);
		}
		case "boolean": {
			const value = options.getBoolean(name);
			return value === null ? null : value ? "Yes" : "No";
		}
		case "user": {
			const user = options.getUser(name);
			return user === null ? null : `@${user.username} (${user.id})`;
		}
		case "channel": {
			const channel = options.getChannel(name);
			return channel === null ? null : `#${channel.name ?? "unknown"} (${channel.id})`;
		}
		case "role": {
			const role = options.getRole(name);
			return role === null ? null : `@${role.name} (${role.id})`;
		}
		case "attachment": {
			const file = options.getAttachment(name);
			return file === null ? null : `${file.name} (${file.url})`;
		}
	}
}

/** The subcommand a run chose, or null for a command without them or a prefix run that named none. */
export function chosenSubcommand(input: CommandInput, command: Command): string | null {
	if (subcommandsOf(command).length === 0) return null;
	try {
		return input.options.getSubcommand(false) || null;
	} catch {
		return null;
	}
}

/** The command as it was run, with its subcommand, e.g. `music play`. */
export function commandWithSubcommand(input: CommandInput, command: Command): string {
	const subcommand = chosenSubcommand(input, command);
	return subcommand === null ? command.name : `${command.name} ${subcommand}`;
}

function readOptions(input: CommandInput, command: Command): { option: CommandOption; value: string }[] {
	const subcommands = subcommandsOf(command);
	const chosen = chosenSubcommand(input, command);
	const declared =
		subcommands.length > 0
			? (subcommands.find((candidate) => candidate.name === chosen)?.options ?? [])
			: (command.options ?? []);

	const given: { option: CommandOption; value: string }[] = [];
	for (const option of declared) {
		let value: string | null;
		try {
			value = readOption(input.options, option);
		} catch {
			continue;
		}
		if (value !== null) given.push({ option, value });
	}
	return given;
}

export function givenOptions(input: CommandInput, command: Command): GivenOption[] {
	return readOptions(input, command).map(({ option, value }) => ({
		name: option.name,
		value: option.unlogged === true ? null : value,
	}));
}

/** What was given for the options this command never logs, so a message that quotes one can be kept without it. */
export function unloggedValues(input: CommandInput, command: Command): string[] {
	return readOptions(input, command)
		.filter(({ option }) => option.unlogged === true)
		.flatMap(({ option, value }) => {
			const choice = option.choices?.find((candidate) => String(candidate.value) === value);
			return choice === undefined ? [value] : [value, choice.name];
		});
}

export function typedText(input: CommandInput, command: Command): string[] {
	return readOptions(input, command)
		.filter(({ option }) => option.type === "string" && option.takesLinks !== true)
		.map(({ value }) => value);
}

export async function dispatch(interaction: CommandInput, command: Command, client: TestifyClient): Promise<void> {
	const subcommands = subcommandsOf(command);
	const chosen = subcommands.length > 0 ? interaction.options.getSubcommand(false) : null;
	const subcommand = subcommands.find((candidate) => candidate.name === chosen);
	const input = command.private === true || subcommand?.private === true ? privately(interaction) : interaction;

	if (subcommand) {
		await subcommand.run(input, client);
		return;
	}

	if (!command.run) {
		throw new UserFacingError(`Pick a subcommand: ${subcommands.map((sub) => `\`${sub.name}\``).join(", ")}.`);
	}

	await command.run(input, client);
}

/** Discord's localisation map for the string filed under a key, or undefined when nothing is translated. */
export type Localise = (key: string) => Record<string, string> | undefined;

/** The key a description's translations are filed under: `warn`, `warn create` or `warn create --reason`. */
export function stringKey(command: string, sub?: string, option?: string): string {
	return [command, sub, option === undefined ? undefined : `--${option}`]
		.filter((part) => part !== undefined)
		.join(" ");
}

const untranslated: Localise = () => undefined;

export function buildSlashCommand(
	command: Command,
	localise: Localise = untranslated,
): SlashCommandBuilder | SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandsOnlyBuilder {
	const builder = new SlashCommandBuilder()
		.setName(command.name)
		.setDescription(command.description)
		.setDescriptionLocalizations(localise(command.name) ?? null);

	builder.setContexts(
		command.guildOnly
			? [InteractionContextType.Guild]
			: [InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel],
	);

	if (command.nsfw) builder.setNSFW(true);
	// Zero hides it from everybody but a server's administrators; `checkCommand` refuses them too.
	if (command.ownerOnly === true) builder.setDefaultMemberPermissions(0);
	else if (command.permissions?.length) {
		builder.setDefaultMemberPermissions(new PermissionsBitField(command.permissions).bitfield);
	}

	for (const option of command.options ?? [])
		addOption(builder, option, localise(stringKey(command.name, undefined, option.name)));

	for (const sub of command.subcommands ?? []) {
		const key = stringKey(command.name, sub.name);
		builder.addSubcommand((subBuilder) => {
			subBuilder
				.setName(sub.name)
				.setDescription(sub.description)
				.setDescriptionLocalizations(localise(key) ?? null);
			for (const option of sub.options ?? [])
				addOption(subBuilder, option, localise(stringKey(command.name, sub.name, option.name)));
			return subBuilder;
		});
	}

	return builder;
}

interface OptionHost {
	addStringOption(build: (option: SlashCommandStringOption) => SlashCommandStringOption): unknown;
	addIntegerOption(build: (option: SlashCommandIntegerOption) => SlashCommandIntegerOption): unknown;
	addNumberOption(build: (option: SlashCommandNumberOption) => SlashCommandNumberOption): unknown;
	addBooleanOption(build: (option: SlashCommandBooleanOption) => SlashCommandBooleanOption): unknown;
	addUserOption(build: (option: SlashCommandUserOption) => SlashCommandUserOption): unknown;
	addChannelOption(build: (option: SlashCommandChannelOption) => SlashCommandChannelOption): unknown;
	addRoleOption(build: (option: SlashCommandRoleOption) => SlashCommandRoleOption): unknown;
	addAttachmentOption(build: (option: SlashCommandAttachmentOption) => SlashCommandAttachmentOption): unknown;
}

function addOption(host: OptionHost, option: CommandOption, translated: Record<string, string> | undefined): void {
	const required = option.required ?? false;
	const localised = translated ?? null;

	switch (option.type) {
		case "string":
			host.addStringOption((builder) => {
				builder
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required);
				if (option.maxLength !== undefined) builder.setMaxLength(option.maxLength);
				if (option.autocomplete) builder.setAutocomplete(true);
				else if (option.choices) {
					builder.addChoices(...option.choices.map((c) => ({ name: c.name, value: String(c.value) })));
				}
				return builder;
			});
			return;

		case "integer":
			host.addIntegerOption((builder) => {
				builder
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required);
				if (option.min !== undefined) builder.setMinValue(option.min);
				if (option.max !== undefined) builder.setMaxValue(option.max);
				if (option.autocomplete) builder.setAutocomplete(true);
				else if (option.choices) {
					builder.addChoices(...option.choices.map((c) => ({ name: c.name, value: Number(c.value) })));
				}
				return builder;
			});
			return;

		case "number":
			host.addNumberOption((builder) => {
				builder
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required);
				if (option.min !== undefined) builder.setMinValue(option.min);
				if (option.max !== undefined) builder.setMaxValue(option.max);
				return builder;
			});
			return;

		case "boolean":
			host.addBooleanOption((b) =>
				b
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required),
			);
			return;

		case "user":
			host.addUserOption((b) =>
				b
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required),
			);
			return;

		case "channel":
			host.addChannelOption((b) =>
				b
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required),
			);
			return;

		case "role":
			host.addRoleOption((b) =>
				b
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required),
			);
			return;

		case "attachment":
			host.addAttachmentOption((b) =>
				b
					.setName(option.name)
					.setDescription(option.description)
					.setDescriptionLocalizations(localised)
					.setRequired(required),
			);
			return;
	}
}

/** `guildOnly: true` already stops a command reaching a DM, but TypeScript cannot see that. */
export function inGuild(interaction: CommandInput): Guild {
	if (!interaction.guild) throw new UserFacingError("This command only works inside a server.");
	return interaction.guild;
}

export function asMember(interaction: CommandInput): GuildMember {
	const member = interaction.member;
	if (!member || !("guild" in member)) throw new UserFacingError("This command only works inside a server.");
	return member;
}

export function inTextChannel(interaction: CommandInput): GuildTextBasedChannel {
	const channel = interaction.channel;
	if (!channel || !("guild" in channel)) throw new UserFacingError("This command only works inside a server.");
	return channel;
}

/**
 * A `channel` option comes back as a partial API object. The bot acts there for whoever named it, so it reaches no
 * further than they could themselves: post there, or for `see`, only read it, as the dashboard's `requireReach` asks.
 */
export function textChannelOption(
	interaction: CommandInput,
	name: string,
	reach: "post" | "see" = "post",
): GuildTextBasedChannel | null {
	const picked = interaction.options.getChannel(name);
	if (!picked) return null;

	const channel = interaction.guild?.channels.cache.get(picked.id);
	if (!channel?.isTextBased()) throw new UserFacingError(`${picked.name} is not a channel I can send messages in.`);

	// Null only for the owner's runner on the website, which reaches every server the bot is in anyway.
	const member = interaction.member;
	if (member !== null && "guild" in member) {
		const missing =
			reach === "post"
				? memberMissingToPost(channel, member)
				: channel.permissionsFor(member).missing(PermissionFlagsBits.ViewChannel);
		if (missing.length > 0) {
			throw new UserFacingError(
				reach === "post"
					? `You cannot post in ${channel.toString()} yourself, so I will not post there for you.`
					: "You cannot see that channel yourself, so you cannot point me at it.",
			);
		}
	}

	return channel;
}

/** `needs` is what the person must hold in the channel itself, since the gate asks it only of the one they typed in. */
export function channelOption(
	interaction: CommandInput,
	name: string,
	needs?: PermissionResolvable,
): GuildBasedChannel | null {
	const picked = interaction.options.getChannel(name);
	if (!picked) return null;

	const channel = interaction.guild?.channels.cache.get(picked.id);
	const member = interaction.member;
	// Null only for the owner's runner on the website, which reaches every server the bot is in anyway.
	const held = member !== null && "guild" in member ? channel?.permissionsFor(member) : undefined;
	if (!channel || (needs !== undefined && held?.has(PermissionFlagsBits.ViewChannel) === false)) {
		throw new UserFacingError("I could not find that channel in this server.");
	}
	if (needs !== undefined && held?.has(needs) === false) {
		throw new UserFacingError(`You cannot manage ${channel.toString()} yourself, so I will not change it for you.`);
	}

	return channel;
}

export function roleOption(interaction: CommandInput, name: string): Role {
	const role = interaction.guild?.roles.cache.get(interaction.options.getRole(name, true).id);
	if (!role) throw new UserFacingError("I could not find that role in this server.");

	return role;
}
