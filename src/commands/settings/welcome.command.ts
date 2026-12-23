import { PermissionFlagsBits } from "discord.js";
import { LIMITS } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { getWelcome, saveWelcome } from "@database/repositories/welcomeRepository";
import { MAX_PICTURE_SIDE, safeToDecode } from "@lib/canvas";
import { canPostIn, reply, successEmbed } from "@lib/discord";
import { recordsSettings } from "@lib/settings";
import { checkBackground, goodbyePanel, greetingFor, normaliseWelcome, readGoodbye, welcomePanel } from "@lib/welcome";

export default recordsSettings(
	["welcome.update"],
	defineCommand({
		name: "welcome",
		description: "Greets new members when they join, and says goodbye when they leave.",
		category: "settings",
		private: true,
		aliases: ["welcome-system", "greet"],
		guildOnly: true,
		permissions: [PermissionFlagsBits.ManageGuild],
		botPermissions: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles],
		subcommands: [
			{
				name: "setup",
				description: "Open the welcome panel.",
				async run(interaction) {
					const guild = inGuild(interaction);
					const config = normaliseWelcome(await getWelcome(guild.id));

					await reply(
						interaction,
						welcomePanel(
							{ config, canSend: config === null || canPostIn(guild, config.channelId) },
							interaction.user.id,
						),
					);
				},
			},
			{
				name: "background",
				description: "Upload a background image for the welcome card.",
				options: [
					{
						name: "image",
						description: "A PNG or JPG, ideally 1024x400.",
						type: "attachment",
						required: true,
					},
				],
				async run(interaction) {
					const guild = inGuild(interaction);
					const config = normaliseWelcome(await getWelcome(guild.id));
					if (config === null) throw new UserFacingError("Set the welcome system up first with `/welcome setup`.");

					const file = interaction.options.getAttachment("image", true);

					// Checked before downloading, so a huge upload never reaches memory.
					const verdict = checkBackground(file);
					if (!verdict.ok) throw new UserFacingError(verdict.reason ?? "That image cannot be used.");

					await interaction.deferReply();

					const failed = new UserFacingError("I could not download that image. Try uploading it again.");
					const response = await fetch(file.url, { signal: AbortSignal.timeout(LIMITS.externalApiTimeoutMs) }).catch(
						() => null,
					);
					if (!response?.ok) throw failed;

					// The timeout runs on while the body arrives, so a download cut off there is refused the same way.
					const image = Buffer.from(
						await response.arrayBuffer().catch(() => {
							throw failed;
						}),
					);

					if (!safeToDecode(image)) {
						throw new UserFacingError(
							`Use a PNG, JPG or WebP no more than ${String(MAX_PICTURE_SIDE)} pixels wide or high.`,
						);
					}

					// Stored as bytes, because Discord's signed attachment URLs expire within hours.
					await saveWelcome(guild.id, {
						background: {
							data: image,
							contentType: file.contentType ?? "image/png",
							name: file.name,
						},
						style: "card",
					});

					await reply(interaction, {
						embeds: [successEmbed("Background saved, and the greeting is now an image card. Try `/welcome test`.")],
					});
				},
			},
			{
				name: "goodbye",
				description: "Open the goodbye panel, for a message when somebody leaves.",
				aliases: ["goodbye"],
				async run(interaction) {
					const guild = inGuild(interaction);

					await reply(interaction, goodbyePanel(await readGoodbye(guild), interaction.user.id));
				},
			},
			{
				name: "test",
				description: "Send yourself the greeting a new member would get.",
				async run(interaction) {
					const guild = inGuild(interaction);
					const settings = await getWelcome(guild.id);
					const config = normaliseWelcome(settings);
					if (config === null) throw new UserFacingError("The welcome system is not set up. Try `/welcome setup`.");

					await interaction.deferReply();

					const member = await guild.members.fetch(interaction.user.id).catch(() => null);
					if (member === null) throw new UserFacingError("I could not read your member profile.");

					await reply(interaction, await greetingFor(member, config, settings));
				},
			},
		],

		async run(interaction) {
			const guild = inGuild(interaction);
			const config = normaliseWelcome(await getWelcome(guild.id));

			await reply(
				interaction,
				welcomePanel({ config, canSend: config === null || canPostIn(guild, config.channelId) }, interaction.user.id),
			);
		},
	}),
);
