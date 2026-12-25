import { defineCommand, inGuild, roleOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, reply } from "@lib/discord";
import { discordTime, escapeMarkdown, formatNumber, permissionNames } from "@lib/format";

export default defineCommand({
	name: "role-info",
	description: "Shows information about a role.",
	category: "info",
	private: true,
	guildOnly: true,
	options: [{ name: "role", description: "The role to look up.", type: "role", required: true }],

	async run(interaction) {
		const role = roleOption(interaction, "role");
		if (role.name === "@everyone") throw new UserFacingError("The `@everyone` role has no useful information.");

		await interaction.deferReply();

		const permissions = permissionNames(role.permissions.toArray());
		// The role's own list holds only the members the bot has met since it started.
		const holders = await inGuild(interaction)
			.roles.fetchMemberCounts()
			.then((counts) => counts.get(role.id) ?? 0)
			.catch(() => role.members.size);

		await reply(interaction, {
			embeds: [
				embed({
					colour: role.colors.primaryColor === 0 ? undefined : role.hexColor,
					category: "info",
					title: `Role: ${escapeMarkdown(role.name)}`,
					fields: [
						{ name: "Colour", value: role.hexColor, inline: true },
						{ name: "Position", value: String(role.position), inline: true },
						{ name: "Members", value: formatNumber(holders), inline: true },
						{ name: "Mentionable", value: role.mentionable ? "Yes" : "No", inline: true },
						{ name: "Hoisted", value: role.hoist ? "Yes" : "No", inline: true },
						{ name: "Managed", value: role.managed ? "Yes" : "No", inline: true },
						{ name: "Created", value: discordTime(role.createdAt, "R") },
						{
							name: `Permissions (${permissions.length})`,
							value: permissions.join(", ") || "None",
						},
					],
					footer: `Role ID: ${role.id}`,
				}),
			],
		});
	},
});
