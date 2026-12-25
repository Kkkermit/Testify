import { defineCommand, inGuild, roleOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed, reply, roleColour } from "@lib/discord";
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

		const colour = roleColour(role);
		const traits = [
			...(role.hoist ? ["shown separately"] : []),
			...(role.mentionable ? ["anyone can mention it"] : []),
			...(role.managed ? ["run by an app"] : []),
		];

		await reply(interaction, {
			embeds: [
				embed({
					colour: role.colors.primaryColor === 0 ? undefined : role.hexColor,
					category: "info",
					title: `Role: ${escapeMarkdown(role.name)}`,
					description: [
						`${role} · \`${role.id}\``,
						"",
						`**Members:** ${formatNumber(holders)}`,
						`**Position:** ${String(role.position)}`,
						...(colour === null ? [] : [`**Colour:** ${colour}`]),
						`**Created:** ${discordTime(role.createdAt, "D")} (${discordTime(role.createdAt, "R")})`,
						...(traits.length === 0 ? [] : [`**Settings:** ${traits.join(", ")}`]),
					].join("\n"),
					fields: [
						{
							name: `Permissions (${permissions.length})`,
							value: permissions.join(", ") || "None",
						},
					],
				}),
			],
		});
	},
});
