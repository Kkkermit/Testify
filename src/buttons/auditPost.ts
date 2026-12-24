import { type Guild, MessageFlags, type User } from "discord.js";
import { theme } from "@config/theme";
import { defineButton } from "@core/button";
import { checkContextMenu } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { refusalEmbed, withoutPings } from "@lib/discord";
import { userInfoCard } from "@lib/info";
import {
	actionEmbed,
	assertMenuTarget,
	AUDIT_POST_ID,
	caseListEmbed,
	CASES_MENU,
	DEFAULT_REASON,
	moderatorOf,
	NOT_BANNED,
	readCases,
	TIMEOUT_MENU,
	timeoutForm,
	UNBAN_MENU,
	unbanForm,
	unbanUser,
	WARN_MENU,
	warnForm,
} from "@lib/moderation";

const GATES: Partial<Record<string, Parameters<typeof checkContextMenu>[2]>> = {
	info: { switchedBy: "user-info" },
	cases: CASES_MENU,
	warn: WARN_MENU,
	timeout: TIMEOUT_MENU,
	unban: UNBAN_MENU,
};

/**
 * The buttons under a log post, which stay there for whoever can read the channel, for ever: every press asks what the
 * matching command would ask of that person now, and answers only to them.
 */
export default defineButton({
	id: AUDIT_POST_ID,

	async run(interaction, { client, action, args }) {
		if (!interaction.inCachedGuild()) return;
		const gate = GATES[action];
		const [targetId] = args;
		if (gate === undefined || targetId === undefined) return;

		const refusal = await checkContextMenu(client, interaction, gate);
		if (refusal !== null) {
			await interaction.reply({ embeds: [refusalEmbed(refusal)], flags: MessageFlags.Ephemeral });
			return;
		}

		const target = await client.users.fetch(targetId).catch(() => null);
		if (target === null) throw new UserFacingError("Discord no longer knows that account.");
		const { guild, member: presser } = interaction;

		if (interaction.isModalSubmit()) {
			if (action !== "unban") return;
			const reason = interaction.fields.getTextInputValue("reason").trim() || DEFAULT_REASON;
			await unbanUser(guild, target.id, moderatorOf(interaction.user), reason);
			await interaction.reply({
				embeds: [
					actionEmbed({
						action: "User unbanned",
						emoji: theme.emoji.success,
						guild,
						target,
						moderator: interaction.user,
						reason,
					}),
				],
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		const member = await guild.members.fetch(target.id).catch(() => null);
		switch (action) {
			case "info":
				await interaction.reply({
					...userInfoCard(target, member, interaction.user.id),
					flags: MessageFlags.Ephemeral,
				});
				return;

			case "cases": {
				const page = await readCases(guild.id, { userId: target.id });
				const answer = { embeds: [caseListEmbed(page, target.username)], flags: MessageFlags.Ephemeral } as const;
				await interaction.reply(withoutPings(answer));
				return;
			}

			case "unban":
				await assertBanned(guild, target);
				await interaction.showModal(unbanForm(target));
				return;

			default: {
				const timingOut = action === "timeout";
				assertMenuTarget(presser, target, member, guild.client.user.id, timingOut);
				const form = timingOut ? timeoutForm : warnForm;
				await interaction.showModal(form(target, interaction.user.id));
			}
		}
	},
});

async function assertBanned(guild: Guild, target: User): Promise<void> {
	if ((await guild.bans.fetch(target.id).catch(() => null)) === null) throw new UserFacingError(NOT_BANNED);
}
