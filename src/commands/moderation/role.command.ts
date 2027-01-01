import { PermissionFlagsBits } from "discord.js";
import { strings } from "@config/strings";
import { asMember, defineCommand, inGuild, roleOption, type CommandInput } from "@core/command";
import { UserFacingError } from "@core/errors";
import { personText, reply, successEmbed } from "@lib/discord";
import { escapeMarkdown } from "@lib/format";
import { memberIn } from "@lib/moderation";
import { grantProblem } from "@lib/roles";

export default defineCommand({
	name: "role",
	description: "Adds or removes a role from a member.",
	category: "moderation",
	private: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageRoles],
	botPermissions: [PermissionFlagsBits.ManageRoles],
	subcommands: [
		{
			name: "add",
			description: "Gives a role to a member.",
			options: [
				{ name: "user", description: "Who to give the role to.", type: "user", required: true },
				{ name: "role", description: "The role to add.", type: "role", required: true },
			],
			run: (interaction) => apply(interaction, "add"),
		},
		{
			name: "remove",
			description: "Takes a role away from a member.",
			options: [
				{ name: "user", description: "Who to take the role from.", type: "user", required: true },
				{ name: "role", description: "The role to remove.", type: "role", required: true },
			],
			run: (interaction) => apply(interaction, "remove"),
		},
	],
});

async function apply(interaction: CommandInput, mode: "add" | "remove"): Promise<void> {
	const guild = inGuild(interaction);
	const moderator = asMember(interaction);
	const target = interaction.options.getUser("user", true);
	const role = roleOption(interaction, "role");

	const problem = grantProblem(moderator, role.id, guild);
	if (problem !== null) throw new UserFacingError(escapeMarkdown(problem));

	const member = await memberIn(guild, target.id);
	if (!member) throw new UserFacingError(strings.moderation.memberNotFound);

	const hasRole = member.roles.cache.has(role.id);
	// Named rather than mentioned, so the refusal still reads where Discord is not there to draw a mention.
	const named = `the **${escapeMarkdown(role.name)}** role`;
	const who = escapeMarkdown(target.username);
	if (mode === "add" && hasRole) throw new UserFacingError(`${who} already has ${named}.`);
	if (mode === "remove" && !hasRole) throw new UserFacingError(`${who} does not have ${named}.`);

	if (mode === "add") await member.roles.add(role, `Added by ${interaction.user.username}`);
	else await member.roles.remove(role, `Removed by ${interaction.user.username}`);

	await reply(interaction, {
		embeds: [
			successEmbed(
				mode === "add" ? `Added ${role} to ${personText(target)}.` : `Removed ${role} from ${personText(target)}.`,
			),
		],
	});
}
