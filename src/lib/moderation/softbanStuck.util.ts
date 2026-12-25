import { DiscordAPIError, type EmbedBuilder, type Guild, RESTJSONErrorCodes } from "discord.js";
import { theme } from "@config/theme";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { type SoftbanEntry } from "@database/models/moderation.schema";
import { embed } from "@lib/discord/embeds.util";
import { personById } from "@lib/discord/people.util";
import { TimedCache } from "@lib/infra/timedCache.util";
import { postToCaseLog } from "@lib/moderation/caseActions.util";
import { memberIn, notifyTarget } from "@lib/moderation/moderationActions.util";

/** By softban, since the job tries one again every ten minutes; a telling that failed is not kept, so it is tried again. */
const told = new TimedCache<void>(Number.POSITIVE_INFINITY, 1_000);

function whyNot(error: DiscordAPIError): string {
	return error.code === RESTJSONErrorCodes.MissingPermissions || error.code === RESTJSONErrorCodes.MissingAccess
		? "I do not have the **Ban Members** permission."
		: "Discord refused it.";
}

function stuckNotice(guild: Guild, softban: SoftbanEntry, error: DiscordAPIError): EmbedBuilder {
	const { userId, moderatorId, reason } = softban;
	return embed({
		colour: theme.colours.warning,
		title: `${theme.emoji.warning} Somebody is still banned after their softban ended`,
		fields: [
			{ name: "Member", value: `${personById(guild.client, userId)}\n\`${userId}\``, inline: true },
			{ name: "Softbanned by", value: personById(guild.client, moderatorId), inline: true },
			{ name: "Reason", value: reason },
			{ name: "Why it was not lifted", value: whyNot(error) },
			{
				name: "What to do",
				value: `Check that I have **Ban Members**, and I will lift it within ten minutes. Or lift it yourself in Server Settings, under Bans.`,
			},
		],
		footer: guild.name,
	});
}

/** The case log, or whoever gave the softban, or the server's owner: the first of them that can be reached. */
async function tellSomebody(guild: Guild, softban: SoftbanEntry, notice: EmbedBuilder): Promise<void> {
	if (await postToCaseLog(guild, notice)) return;

	for (const id of new Set([softban.moderatorId, guild.ownerId])) {
		if (id === guild.client.user.id) continue;
		const member = await memberIn(guild, id);
		if (member !== null && (await notifyTarget(member.user, notice)) !== null) return;
	}
	throw new Error("There is no case log I can post in, and neither the moderator nor the owner takes my messages.");
}

/** Once for each softban Discord refused to end. Never throws, so the ones after it in the queue are still lifted. */
export async function tellSoftbanStuck(guild: Guild, softban: SoftbanEntry, error: unknown): Promise<void> {
	// Without an answer the ban may well be gone, and the job asks again.
	if (!(error instanceof DiscordAPIError)) return;

	const key = `${guild.id}:${softban.userId}:${String(softban.createdAt.getTime())}`;
	await told
		.get(key, () => tellSomebody(guild, softban, stuckNotice(guild, softban, error)))
		.catch((failure: unknown) => {
			(guild.client as TestifyClient).logger.warn(
				{ err: toError(failure), guildId: guild.id, userId: softban.userId },
				"[SOFTBAN] Could not tell a moderator that somebody is still banned after their softban ended.",
			);
		});
}
