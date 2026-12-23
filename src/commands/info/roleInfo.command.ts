import { defineCommand, roleOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, reply } from "@lib/discord";
import { discordTime, escapeMarkdown, formatNumber, humanisePermission, truncate } from "@lib/format";

export default defineCommand({
	name: "role-info",
	description: "Shows information about a role.",
	category: "info",
	private: true,
	guildOnly: true,
	options: [{ name: "role", description: "The role to look up.", type: "role", required: true }],

	async run(interaction) {
		const role = roleOption(interaction, "role");
		if (!role) throw new UserFacingError("I could not find that role in this server.");
		if (role.name === "@everyone") throw new UserFacingError("The `@everyone` role has no useful information.");

		const permissions = role.permissions.toArray();

		await reply(interaction, {
			embeds: [
				embed({
					colour: role.colors.primaryColor === 0 ? undefined : role.hexColor,
					category: "info",
					title: `Role: ${escapeMarkdown(role.name)}`,
					fields: [
						{ name: "Colour", value: role.hexColor, inline: true },
						{ name: "Position", value: String(role.position), inline: true },
						{ name: "Members", value: formatNumber(role.members.size), inline: true },
						{ name: "Mentionable", value: role.mentionable ? "Yes" : "No", inline: true },
						{ name: "Hoisted", value: role.hoist ? "Yes" : "No", inline: true },
						{ name: "Managed", value: role.managed ? "Yes" : "No", inline: true },
						{ name: "Created", value: discordTime(role.createdAt, "R") },
						{
							name: `Permissions (${permissions.length})`,
							value: truncate(permissions.map(humanisePermission).join(", ") || "None", 1_000),
						},
					],
					footer: `Role ID: ${role.id}`,
				}),
			],
		});
	},
});
