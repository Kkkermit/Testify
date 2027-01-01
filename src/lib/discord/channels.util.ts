import {
	type BaseInteraction,
	type Channel,
	DiscordAPIError,
	type Guild,
	type GuildBasedChannel,
	type GuildChannelCreateOptions,
	type GuildChannelTypes,
	type GuildMember,
	type GuildTextBasedChannel,
	type MappedGuildChannelTypes,
	type Message,
	PermissionFlagsBits,
	type PermissionResolvable,
	PermissionsBitField,
	type PermissionsString,
	RESTJSONErrorCodes,
} from "discord.js";
import { type BotLanguage } from "@config/languages";
import { UserFacingError } from "@core/errors";
import { permissionList, say } from "@core/language";
import { because, needsPermissions } from "@core/why";

/** View Channel, then Send Messages, or Send Messages in Threads for a thread, which Discord asks there instead. */
function postingNeeds(channel: GuildBasedChannel, also: readonly PermissionResolvable[]): PermissionResolvable[] {
	return [
		PermissionFlagsBits.ViewChannel,
		channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages,
		...also,
	];
}

export function missingToPost(
	channel: GuildBasedChannel,
	also: readonly PermissionResolvable[] = [],
): PermissionsString[] {
	return botMissing(channel, postingNeeds(channel, also));
}

function botMissing(channel: GuildBasedChannel, needs: readonly PermissionResolvable[]): PermissionsString[] {
	const me = channel.guild.members.me;

	return me === null ? new PermissionsBitField(needs).toArray() : channel.permissionsFor(me).missing([...needs]);
}

/** What a person lacks to post in a channel themselves, by the rule the bot is held to. */
export function memberMissingToPost(channel: GuildBasedChannel, member: GuildMember): PermissionsString[] {
	return channel.permissionsFor(member).missing(postingNeeds(channel, []));
}

/** Whether the bot could actually post in a channel, which is what lets a picker grey one out before a save. */
export function canPostIn(guild: Guild, channelId: string, also: readonly PermissionResolvable[] = []): boolean {
	const channel = guild.channels.cache.get(channelId);

	return channel === undefined ? false : canPostInChannel(guild, channel, also);
}

export function canPostInChannel(
	guild: Guild,
	channel: GuildBasedChannel,
	also: readonly PermissionResolvable[] = [],
): boolean {
	const me = guild.members.me;

	return me !== null && channel.isTextBased() && channel.permissionsFor(me).has(postingNeeds(channel, also));
}

/**
 * Whether a post nobody asked for would go through now, for a handler that has nobody to tell when it would not. A bot
 * in a timeout cannot post, which discord.js leaves out of `permissionsFor`.
 */
export function canPostNow(channel: Channel, also: readonly PermissionResolvable[] = []): boolean {
	if (channel.isDMBased()) return true;

	const me = channel.guild.members.me;
	// Null for a thread whose parent is not cached, where only Discord can say.
	const held = me === null ? null : channel.permissionsFor(me.id);
	if (me === null || held === null) return true;
	if (me.isCommunicationDisabled() && !held.has(PermissionFlagsBits.Administrator)) return false;

	return held.has(postingNeeds(channel, also));
}

/** A reply also needs Read Message History, or Discord refuses it. */
const TO_REPLY = [PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory];

export function canReplyWithEmbed(message: Message): boolean {
	return canPostNow(message.channel, TO_REPLY);
}

export function missingToReply(channel: GuildBasedChannel): PermissionsString[] {
	return missingToPost(channel, TO_REPLY);
}

/** Refuses, naming what is missing, before a send Discord would refuse with "Missing Access". */
export function requirePostable(
	channel: GuildTextBasedChannel,
	language: BotLanguage,
	also: readonly PermissionResolvable[] = [],
): void {
	requireBotCan(channel, language, postingNeeds(channel, also));
}

export function requireBotCan(
	channel: GuildBasedChannel,
	language: BotLanguage,
	needs: readonly PermissionResolvable[],
): void {
	const missing = botMissing(channel, [PermissionFlagsBits.ViewChannel, ...needs]);
	if (missing.length > 0) {
		throw new UserFacingError(
			say(language, "iNeedIn", { channel: channel.toString(), permissions: permissionList(language, missing) }),
			because("bot_lacks", needsPermissions(missing, channel)),
		);
	}
}

/** Refuses a press from somebody who may no longer change a server's settings, saying what they tried: "change the prefix". */
export function requireManageServer(interaction: Pick<BaseInteraction, "memberPermissions">, action: string): void {
	if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) !== true) {
		throw new UserFacingError(`You need the Manage Server permission to ${action}.`);
	}
}

/** Makes the channel outside its category when Discord says that one is full or gone. */
export async function createChannelIn<T extends GuildChannelTypes>(
	guild: Guild,
	categoryId: string | null,
	options: GuildChannelCreateOptions & { type: T },
): Promise<MappedGuildChannelTypes[T]> {
	if (categoryId === null) return guild.channels.create(options);

	return guild.channels.create({ ...options, parent: categoryId }).catch((error: unknown) => {
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.InvalidFormBodyOrContentType) {
			return guild.channels.create(options);
		}
		throw error;
	});
}

/** Discord hides a channel from whoever cannot view it; a bot owner, who need not be a member, is `undefined` here. */
export function readerSees(channel: GuildBasedChannel, reader: GuildMember | undefined): boolean {
	return reader === undefined || channel.permissionsFor(reader).has(PermissionFlagsBits.ViewChannel);
}

/** A thread has no age restriction of its own; it is as restricted as the channel it is in. */
export function ageRestricted(channel: Channel | null): boolean {
	const judged = channel?.isThread() ? channel.parent : channel;
	return judged !== null && "nsfw" in judged && judged.nsfw;
}
