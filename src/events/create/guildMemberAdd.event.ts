import { Events, type GuildMember } from "discord.js";
import { DAY_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { defineEvent } from "@core/event";
import { RateLimiter } from "@core/rateLimiter";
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

/** A role or a channel set up wrong fails for everybody who joins, so each fault is named once a day. */
const named = new RateLimiter({ limit: 1, windowMs: DAY_MS });

export default defineEvent({
	name: Events.GuildMemberAdd,
	async run(client: TestifyClient, member: GuildMember) {
		const { memberCount, id: guildId } = member.guild;
		const warnDaily = (fields: { roleId?: string; channelId?: string; err?: Error }, message: string): void => {
			const fault = [guildId, fields.roleId ?? fields.channelId, fields.err?.message, message].join(":");
			if (!named.check(fault).allowed) return;
			client.logger.warn({ ...fields, guildId }, message);
		};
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
						warnDaily(
							{ roleId },
							"[AUTO_ROLE] Did not give a role on join, because it now carries moderation or admin permissions. Choose another with /auto-role.",
						);
						return;
					}

					await member.roles.add(roleId, "Auto-role").catch((error: unknown) => {
						warnDaily(
							{ err: toError(error), roleId },
							"[AUTO_ROLE] Could not give a role on join. Check that the role still exists and sits below the bot's highest role.",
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
					warnDaily(
						{ err: toError(error), channelId: channel.id },
						"[WELCOME] Could not draw the welcome message, so a new member was not greeted.",
					);
					return null;
				});

				if (greeting !== null) {
					await channel.send(greeting).catch((error: unknown) => {
						warnDaily(
							{ err: toError(error), channelId: channel.id },
							"[WELCOME] Could not post the welcome message. Check that the bot can post and embed links in that channel.",
						);
					});
				}
			}
		}

		await syncVoiceCounters(client, member.guild);
		await logged;
	},
});
