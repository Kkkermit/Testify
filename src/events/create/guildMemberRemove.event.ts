import { Events, type GuildMember, type PartialGuildMember } from "discord.js";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { defineEvent } from "@core/event";
import { removeAccess } from "@database/repositories/dashboardAccessRepository";
import { forgetLeaver } from "@lib/birthdays";
import { countMove } from "@lib/info";
import { trackLeave } from "@lib/invites";
import { memberLeft, writeAuditLog } from "@lib/moderation";
import { syncVoiceCounters } from "@lib/settings";
import { sendGoodbye } from "@lib/welcome";

const throttle = new ErrorThrottle();

export default defineEvent({
	name: Events.GuildMemberRemove,
	async run(client: TestifyClient, member: GuildMember | PartialGuildMember) {
		countMove(client, member, "leave");

		// Each step stands alone, so a goodbye that fails cannot leave the member's birthday or dashboard access behind.
		const steps: Record<string, () => Promise<unknown>> = {
			auditLog: () => writeAuditLog(client, member.guild, memberLeft(member, Date.now())),
			goodbye: () => sendGoodbye(client, member),
			birthday: () => forgetLeaver(member.guild.id, member.id),
			dashboardAccess: () => removeAccess(member.guild.id, member.id),
			...(client.featuresOff.has("invites") ? {} : { invites: () => trackLeave(member) }),
			counters: () => syncVoiceCounters(client, member.guild),
		};

		const names = Object.keys(steps);
		const outcomes = await Promise.allSettled(Object.values(steps).map(async (step) => step()));
		outcomes.forEach((outcome, index) => {
			if (outcome.status === "fulfilled") return;
			if (reportDatabaseTrouble(client.logger, "MEMBER_LEAVE", outcome.reason)) return;

			const err = toError(outcome.reason);
			const where = { step: names[index], guildId: member.guild.id };
			const repeats = throttle.repeats(JSON.stringify([where, err.message]));
			if (repeats === null) return;
			client.logger.error(
				{ err, ...where, ...repeats },
				"[MEMBER_LEAVE] One thing the bot does when a member leaves failed. The step field says which, and the others still ran.",
			);
		});
	},
});
