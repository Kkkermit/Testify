import { Events, type GuildMember } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { defineEvent } from "@core/event";
import { getAutoRoles } from "@database/repositories/autoRoleRepository";
import { getWelcome } from "@database/repositories/welcomeRepository";
import { canPostNow } from "@lib/discord";
import { countMove } from "@lib/info";
import { trackJoin } from "@lib/invites";
import { memberJoined, writeAuditLog } from "@lib/moderation";
import { guardJoin } from "@lib/raid";
import { isPowerful } from "@lib/roles";
import { syncVoiceCounters } from "@lib/settings";
import { greetingFor, normaliseWelcome } from "@lib/welcome";

export default defineEvent({
	name: Events.GuildMemberAdd,
	async run(client: TestifyClient, member: GuildMember) {
		const { memberCount } = member.guild;
		countMove(client, member, "join");
		// First, so the invites are read before another join can move their counts on.
		const invite = client.featuresOff.has("invites") ? null : await trackJoin(client, member);
		await guardJoin(client, member);

		// Not waited for here: it may hold back a moment for who added a bot, and roles and the welcome must not.
		const logged = writeAuditLog(client, member.guild, memberJoined(member, memberCount, invite, Date.now()));

		const autoRoles = await getAutoRoles(member.guild.id);
		if (autoRoles && autoRoles.roleIds.length > 0) {
			await Promise.all(
				autoRoles.roleIds.map(async (roleId) => {
					// Everybody who joins is given these, so a role given moderation powers since it was chosen is held back.
					const role = member.guild.roles.cache.get(roleId);
					if (role !== undefined && isPowerful(role)) {
						client.logger.warn(
							{ roleId, guildId: member.guild.id },
							"[AUTO_ROLE] Did not give a role on join, because it now carries moderation or admin permissions. Choose another with /auto-role.",
						);
						return;
					}

					await member.roles.add(roleId, "Auto-role").catch((error: unknown) => {
						client.logger.warn(
							{ err: toError(error), roleId, guildId: member.guild.id },
							"[AUTO_ROLE] Could not give a role on join. Check the role sits below the bot's highest role.",
						);
					});
				}),
			);
		}

		const settings = await getWelcome(member.guild.id);
		const welcome = normaliseWelcome(settings);

		if (welcome !== null) {
			const channel = await client.channels.fetch(welcome.channelId).catch(() => null);

			if (channel?.isTextBased() === true && channel.isSendable() && canPostNow(channel)) {
				const greeting = await greetingFor(member, welcome, settings, memberCount).catch((error: unknown) => {
					client.logger.warn(
						{ err: toError(error), guildId: member.guild.id },
						"[WELCOME] Could not build the greeting",
					);
					return null;
				});

				if (greeting !== null) {
					await channel.send(greeting).catch((error: unknown) => {
						client.logger.warn(
							{ err: toError(error), guildId: member.guild.id, channelId: channel.id },
							"[WELCOME] Could not post the welcome message. Check the bot can post and embed links in that channel.",
						);
					});
				}
			}
		}

		await syncVoiceCounters(client, member.guild);
		await logged;
	},
});
