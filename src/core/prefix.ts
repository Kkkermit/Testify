import {
	type Attachment,
	type EmbedBuilder,
	type Guild,
	type GuildBasedChannel,
	type GuildMember,
	type InteractionEditReplyOptions,
	type InteractionReplyOptions,
	type Message,
	MessageFlags,
	MessageFlagsBitField,
	type MessageFlagsResolvable,
	type PermissionsBitField,
	type Role,
	type TextBasedChannel,
	type User,
} from "discord.js";
import { type TestifyClient } from "@core/client";
import {
	type Command,
	type CommandInput,
	type CommandInputOptions,
	type CommandOption,
	OptionReader,
	subcommandsOf,
} from "@core/command";
import { UserFacingError } from "@core/errors";
import { PRIVATE_TIDY_MS } from "@lib/discord/discord.constants";
import { replyTemporarily, tidyNote, withTidyNote } from "@lib/discord/tidyReply.util";

/** Lets `t?ban @someone spamming` run the exact same code as `/ban`. */

const MENTION = /^<@!?(\d+)>$/;
const CHANNEL_MENTION = /^<#(\d+)>$/;
const ROLE_MENTION = /^<@&(\d+)>$/;
const SNOWFLAKE = /^\d{17,20}$/;

const YES = ["true", "yes", "y", "on", "1"];
const NO = ["false", "no", "n", "off", "0"];

interface Word {
	value: string;
	/** With its quotes and the space in front of it. */
	written: string;
}

const LEFT_OUT: Word = { value: "", written: "" };

/** Splits on spaces, but keeps "quoted phrases" in one piece, in the curly quotes a phone types as well. */
function splitArgs(input: string): Word[] {
	const pattern = /\s*(?:"([^"]*)"|[“”„]([^“”„]*)[“”]|'([^']*)'|(\S+))/g;

	return [...input.matchAll(pattern)].map((match) => ({
		value: match[1] ?? match[2] ?? match[3] ?? match[4] ?? "",
		written: match[0],
	}));
}

function freeText(words: Word[]): string {
	if (words.length === 1) return words[0]!.value;
	return words
		.map((word) => word.written)
		.join("")
		.trim();
}

/** Whether a word can only be meant for an option of this type, so free text before it never claims it. */
function plainlyFor(option: CommandOption, word: string): boolean {
	switch (option.type) {
		case "integer":
			return /^-?\d+$/.test(word);
		case "number":
			return /^-?\d+(\.\d+)?$/.test(word);
		case "boolean":
			return /^(true|false)$/i.test(word);
		case "user":
			return MENTION.test(word) || SNOWFLAKE.test(word);
		case "channel":
			return CHANNEL_MENTION.test(word) || SNOWFLAKE.test(word);
		case "role":
			return ROLE_MENTION.test(word) || SNOWFLAKE.test(word);
		case "string":
		case "attachment":
			return false;
	}
}

/** Words to options in order; free text takes the rest, less the words plainly meant for the options after it. */
function positionalValues(
	declared: CommandOption[],
	typed: Word[],
	names: (option: CommandOption, word: string) => boolean,
): Map<string, string> {
	const values = new Map<string, string>();
	const set = (name: string, value: string | undefined): void => {
		if (value !== undefined && value !== "") values.set(name, value);
	};
	// An attachment arrives with the message, not as a word.
	const options = declared.filter((option) => option.type !== "attachment");
	const words = [...typed];

	for (const [index, option] of options.entries()) {
		const later = options.slice(index + 1);
		if (option.type !== "string" || later.some((next) => next.type === "string")) {
			const word = words[index]?.value;
			// `t?lock raid in progress` leaves the channel out, so its first word belongs to the reason.
			const leftOut = option.type !== "string" && option.required !== true && later[0]?.type === "string";
			if (leftOut && word !== undefined && !names(option, word)) words.splice(index, 0, LEFT_OUT);
			else set(option.name, word);
			continue;
		}

		const rest = words.slice(index);
		let claimed = Math.max(0, Math.min(later.length, rest.length - 1));
		while (
			claimed > 0 &&
			!later.slice(0, claimed).every((next, at) => plainlyFor(next, rest[rest.length - claimed + at]!.value))
		) {
			claimed -= 1;
		}

		set(option.name, freeText(rest.slice(0, rest.length - claimed)));
		later.slice(0, claimed).forEach((next, at) => set(next.name, rest[rest.length - claimed + at]?.value));
		break;
	}

	return values;
}

interface ParsedMessage {
	name: string;
	args: Word[];
	/** The prefix as it was typed, or null when the bot was mentioned instead. */
	prefix: string | null;
}

export function parseMessage(content: string, prefix: string, botId: string): ParsedMessage | null {
	const mention = new RegExp(`^<@!?${botId}>\\s+`);
	const mentioned = mention.exec(content)?.[0] ?? null;
	const typed = content.slice(0, prefix.length);
	// `T?help` reaches the same command as `t?help`, the way a phone's auto-capitalisation types it.
	const used = mentioned ?? (typed.toLowerCase() === prefix.toLowerCase() ? typed : null);
	if (used === null) return null;

	const [name, ...args] = splitArgs(content.slice(used.length).trim());
	if (name === undefined || name.value === "") return null;

	return { name: name.value.toLowerCase(), args, prefix: mentioned === null ? used : null };
}

class PrefixOptions extends OptionReader implements CommandInputOptions {
	private readonly message: Message;
	private readonly command: Command;
	private readonly args: Word[];
	private parsed: { values: Map<string, string>; subcommand: string | null; declared: CommandOption[] } | null = null;

	constructor(message: Message, command: Command, args: readonly (string | Word)[]) {
		super();
		this.message = message;
		this.command = command;
		this.args = args.map((arg) => (typeof arg === "string" ? { value: arg, written: ` ${arg}` } : arg));
	}

	/** Parsed on first use; a missing or unknown subcommand throws, which `checkCommand` answers as a refusal. */
	private get state(): { values: Map<string, string>; subcommand: string | null; declared: CommandOption[] } {
		if (this.parsed !== null) return this.parsed;

		const subcommands = subcommandsOf(this.command);
		const values = new Map<string, string>();
		let remaining = this.args;
		let declared: CommandOption[];
		let subcommand: string | null = null;

		// A command's own `run` is what its name alone reaches, since a slash command can never arrive without a subcommand.
		const bare = remaining.length === 0 && this.command.run !== undefined;

		if (subcommands.length > 0 && !bare) {
			const wanted = remaining[0]?.value.toLowerCase() ?? "";
			const chosen = subcommands.find((candidate) => candidate.name === wanted);

			if (!chosen) {
				throw new UserFacingError(`Pick one of: ${subcommands.map((sub) => `\`${sub.name}\``).join(", ")}.`);
			}

			subcommand = chosen.name;
			declared = chosen.options ?? [];
			remaining = remaining.slice(1);
		} else {
			declared = this.command.options ?? [];
		}

		const names = (option: CommandOption, word: string): boolean => this.names(option, word);
		for (const [name, value] of positionalValues(declared, remaining, names)) values.set(name, value);

		this.parsed = { values, subcommand, declared };
		return this.parsed;
	}

	/** Whether a word is an attempt at this option, a misspelt `#channel` included. */
	private names(option: CommandOption, word: string): boolean {
		if (plainlyFor(option, word)) return true;
		if (option.type === "channel") return word.startsWith("#") || this.channelNamed(word) !== undefined;
		if (option.type === "role") return this.roleNamed(word) !== undefined;
		return option.type === "user" && this.userNamed(word) !== undefined;
	}

	private userNamed(name: string): User | undefined {
		const lowered = name.toLowerCase();
		return this.message.guild?.members.cache.find((member) => member.user.username.toLowerCase() === lowered)?.user;
	}

	private channelNamed(name: string): GuildBasedChannel | undefined {
		const bare = name.replace(/^#/, "");
		return this.message.guild?.channels.cache.find((channel) => channel.name === bare);
	}

	private roleNamed(name: string): Role | undefined {
		const lowered = name.toLowerCase();
		return this.message.guild?.roles.cache.find((role) => role.name.toLowerCase() === lowered);
	}

	/** Fetches anybody given by ID or mention that the cache lacks, so `t?ban <id>` reaches somebody who has left. */
	async prepare(): Promise<void> {
		let state: { values: Map<string, string>; declared: CommandOption[] };
		try {
			state = this.state;
		} catch {
			return;
		}

		const guild = this.message.guild;
		const ids = state.declared
			.filter((option) => option.type === "user")
			.map((option) => state.values.get(option.name) ?? "")
			.map((raw) => MENTION.exec(raw)?.[1] ?? (SNOWFLAKE.test(raw) ? raw : null))
			.filter((id): id is string => id !== null && !this.message.client.users.cache.has(id));

		await Promise.all(
			ids.map(async (id) => {
				// A member fetch also fills the user cache, and the member cache a command reads afterwards.
				const member = guild === null ? null : await guild.members.fetch(id).catch(() => null);
				if (member === null) await this.message.client.users.fetch(id).catch(() => null);
			}),
		);
	}

	protected raw(name: string): string | undefined {
		return this.state.values.get(name);
	}

	protected declaration(name: string): CommandOption | undefined {
		return this.state.declared.find((option) => option.name === name);
	}

	getSubcommand(required?: boolean): string {
		const { subcommand } = this.state;
		if (subcommand === null && required !== false) throw new UserFacingError("That command needs a subcommand.");
		return subcommand ?? "";
	}

	getString(name: string, required: true): string;
	getString(name: string, required?: boolean): string | null;
	getString(name: string, required?: boolean): string | null {
		return this.require(name, this.text(name), required);
	}

	getInteger(name: string, required: true): number;
	getInteger(name: string, required?: boolean): number | null;
	getInteger(name: string, required?: boolean): number | null {
		return this.require(name, this.number(name, Number.isInteger), required);
	}

	getNumber(name: string, required: true): number;
	getNumber(name: string, required?: boolean): number | null;
	getNumber(name: string, required?: boolean): number | null {
		return this.require(name, this.number(name, Number.isFinite), required);
	}

	getBoolean(name: string, required: true): boolean;
	getBoolean(name: string, required?: boolean): boolean | null;
	getBoolean(name: string, required?: boolean): boolean | null {
		const raw = this.raw(name)?.toLowerCase();
		if (raw === undefined) return this.require(name, null, required);
		if (YES.includes(raw)) return true;
		if (NO.includes(raw)) return false;
		throw new UserFacingError(`\`${name}\` has to be \`true\` or \`false\`.`);
	}

	getUser(name: string, required: true): User;
	getUser(name: string, required?: boolean): User | null;
	getUser(name: string, required?: boolean): User | null {
		const raw = this.raw(name);
		if (raw === undefined) return this.require(name, null, required);

		const mentioned = this.message.mentions.users.find((user) => raw.includes(user.id));
		if (mentioned) return mentioned;

		const id = MENTION.exec(raw)?.[1] ?? (SNOWFLAKE.test(raw) ? raw : null);
		if (id !== null) {
			const cached = this.message.client.users.cache.get(id);
			if (cached) return cached;
		}

		return this.found(name, this.userNamed(raw));
	}

	getChannel(name: string, required: true): GuildBasedChannel;
	getChannel(name: string, required?: boolean): GuildBasedChannel | null;
	getChannel(name: string, required?: boolean): GuildBasedChannel | null {
		const raw = this.raw(name);
		if (raw === undefined) return this.require(name, null, required);

		const id = CHANNEL_MENTION.exec(raw)?.[1] ?? (SNOWFLAKE.test(raw) ? raw : null);
		return this.found(name, id === null ? this.channelNamed(raw) : this.message.guild?.channels.cache.get(id));
	}

	getRole(name: string, required: true): Role;
	getRole(name: string, required?: boolean): Role | null;
	getRole(name: string, required?: boolean): Role | null {
		const raw = this.raw(name);
		if (raw === undefined) return this.require(name, null, required);

		const id = ROLE_MENTION.exec(raw)?.[1] ?? (SNOWFLAKE.test(raw) ? raw : null);
		return this.found(name, id === null ? this.roleNamed(raw) : this.message.guild?.roles.cache.get(id));
	}

	getAttachment(name: string, required: true): Attachment;
	getAttachment(name: string, required?: boolean): Attachment | null;
	getAttachment(name: string, required?: boolean): Attachment | null {
		return this.require(name, this.message.attachments.first() ?? null, required);
	}
}

/** A message pretending to be a slash interaction, closely enough that a command cannot tell. */
export class PrefixInteraction implements CommandInput {
	readonly id: string;
	readonly options: PrefixOptions;
	readonly user: User;
	readonly member: GuildMember | null;
	readonly guild: Guild | null;
	readonly guildId: string | null;
	readonly channel: TextBasedChannel | null;
	readonly client: Message["client"];
	readonly commandName: string;

	deferred = false;
	replied = false;

	private sent: Message | null = null;
	/** When a private command's replies, and the message that ran it, are deleted. */
	private deadline: number | null = null;

	constructor(
		private readonly message: Message,
		command: Command,
		args: readonly (string | Word)[],
	) {
		this.id = message.id;
		this.options = new PrefixOptions(message, command, args);
		this.user = message.author;
		this.member = message.member;
		this.guild = message.guild;
		this.guildId = message.guildId;
		this.channel = message.channel;
		this.client = message.client;
		this.commandName = command.name;
	}

	get memberPermissions(): Readonly<PermissionsBitField> | null {
		if (this.member === null || this.channel === null || this.channel.isDMBased()) return null;
		return this.member.permissionsIn(this.channel);
	}

	/** A message has no thinking state, so the channel shows typing instead. */
	async deferReply(): Promise<void> {
		this.deferred = true;
		// Only a courtesy, so a refusal is ignored.
		if (this.channel !== null && "sendTyping" in this.channel) await this.channel.sendTyping().catch(() => undefined);
	}

	async reply(options: InteractionReplyOptions | string): Promise<Message> {
		return this.send(options);
	}

	async editReply(options: InteractionEditReplyOptions | string): Promise<Message> {
		return this.send(options);
	}

	/** A follow-up is a second message, so it never edits the first. */
	async followUp(options: InteractionReplyOptions | string): Promise<Message> {
		const sent = await this.message.reply(this.tidied(asReply(options)));
		this.deleteLater(sent);
		return sent;
	}

	tidyAway(): void {
		this.deadline ??= Date.now() + PRIVATE_TIDY_MS;
	}

	async replyBriefly(embed: EmbedBuilder): Promise<void> {
		await replyTemporarily(this.message.client as TestifyClient, this.message, embed);
	}

	fetchReply(): Promise<Message> {
		if (this.sent === null) throw new UserFacingError("Nothing has been sent yet.");
		return Promise.resolve(this.sent);
	}

	/** The first answer replies to the message and later ones edit that reply, as a slash command does. */
	private async send(options: InteractionReplyOptions | InteractionEditReplyOptions | string): Promise<Message> {
		const payload = this.tidied(asReply(options));
		const first = this.sent === null;

		this.sent = this.sent === null ? await this.message.reply(payload) : await this.sent.edit(payload);
		this.replied = true;
		this.deferred = false;

		if (first) {
			this.deleteLater(this.sent);
			// Never somebody's own message in a direct message, nor one without Manage Messages.
			if (this.message.deletable) this.deleteLater(this.message);
		}

		return this.sent;
	}

	private tidied<T extends Parameters<typeof withTidyNote>[0]>(payload: T): T {
		return this.deadline === null ? payload : withTidyNote(payload, tidyNote(this.deadline));
	}

	private deleteLater(message: Message): void {
		if (this.deadline === null) return;

		const client = this.message.client as TestifyClient;
		client.timers.after(`tidy:${message.id}`, Math.max(0, this.deadline - Date.now()), async () => {
			await message.delete().catch(() => null);
		});
	}
}

/** Discord rejects the ephemeral flag on a message, but a V2 message still needs its own flag. */
function withoutInteractionFlags(options: InteractionReplyOptions | InteractionEditReplyOptions | string): never {
	if (typeof options === "string") return { content: options } as never;

	const { flags, ...rest } = options as InteractionReplyOptions;
	if (flags === undefined) return rest as never;

	const kept = new MessageFlagsBitField(flags as MessageFlagsResolvable).remove(MessageFlags.Ephemeral).bitfield;
	return (kept === 0 ? rest : { ...rest, flags: kept }) as never;
}

/** A message deleted before the answer, by its author or by the command itself, still gets one, as a plain message. */
function asReply(options: InteractionReplyOptions | InteractionEditReplyOptions | string): never {
	return { ...(withoutInteractionFlags(options) as object), failIfNotExists: false } as never;
}
