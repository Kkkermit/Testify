import { DiscordAPIError, PermissionFlagsBits, RESTJSONErrorCodes } from "discord.js";
import { type CommandInput, defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { fetchPicture } from "@lib/canvas";
import { embed, reply } from "@lib/discord";

const CUSTOM_EMOJI = /^<(a)?:\w+:(\d{15,})>$/;

/** Discord's own limit on a sticker's file, asked before the upload is downloaded so a huge one never reaches memory. */
const STICKER_MAX_BYTES = 512 * 1024;

const NO_ROOM = new Set<number | string>([
	RESTJSONErrorCodes.MaximumNumberOfEmojisReached,
	RESTJSONErrorCodes.MaximumNumberOfAnimatedEmojisReached,
	RESTJSONErrorCodes.MaximumNumberOfStickersReached,
]);

const BAD_FILE = new Set<number | string>([
	RESTJSONErrorCodes.InvalidFormBodyOrContentType,
	RESTJSONErrorCodes.FileUploadedExceedsMaximumSize,
	RESTJSONErrorCodes.InvalidFileUploaded,
	RESTJSONErrorCodes.FailedToResizeAssetBelowTheMaximumSize,
]);

async function added<T>(create: () => Promise<T>, accepts: string): Promise<T> {
	try {
		return await create();
	} catch (error) {
		if (error instanceof DiscordAPIError && NO_ROOM.has(error.code)) {
			throw new UserFacingError("This server has no room for another one. Remove one first.");
		}
		if (error instanceof DiscordAPIError && BAD_FILE.has(error.code)) {
			throw new UserFacingError(`Discord would not take that file. ${accepts}`);
		}
		throw error;
	}
}

function nameOption(interaction: CommandInput): string {
	const name = interaction.options.getString("name", true).trim();
	if (name.length < 2) throw new UserFacingError("The name needs at least two characters.");
	return name;
}

export default defineCommand({
	name: "add",
	description: "Adds an emoji or sticker to the server.",
	category: "moderation",
	private: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.CreateGuildExpressions],
	botPermissions: [PermissionFlagsBits.CreateGuildExpressions],
	subcommands: [
		{
			name: "emoji",
			description: "Steal an emoji into this server.",
			options: [
				{ name: "emoji", description: "The custom emoji or an image URL.", type: "string", required: true },
				{ name: "name", description: "The name for the new emoji.", type: "string", required: true, maxLength: 32 },
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const input = interaction.options.getString("emoji", true).trim();
				const name = nameOption(interaction).replace(/\W/g, "_");

				const match = CUSTOM_EMOJI.exec(input);
				const url = match
					? `https://cdn.discordapp.com/emojis/${match[2]}.${match[1] === "a" ? "gif" : "png"}?quality=lossless`
					: input;

				if (!url.startsWith("https://")) {
					throw new UserFacingError(
						"Provide a custom emoji or an `https://` image URL. Default emoji cannot be added.",
					);
				}

				await interaction.deferReply();
				// Fetched here, within a size and a time, since discord.js reads whatever an address sends into memory.
				const image = await fetchPicture(url);
				if (image === null) {
					throw new UserFacingError("I could not fetch a PNG, JPG, WebP or GIF of a sensible size from that address.");
				}

				const created = await added(
					() => guild.emojis.create({ attachment: image, name, reason: `Added by ${interaction.user.username}` }),
					"An emoji can be 256 KB at most.",
				);

				await reply(interaction, {
					embeds: [
						embed({
							category: "moderation",
							title: "Emoji added",
							description: `${created} was added as \`:${created.name}:\`.`,
							thumbnail: created.imageURL(),
						}),
					],
				});
			},
		},
		{
			name: "sticker",
			description: "Add a sticker to this server.",
			options: [
				{ name: "sticker", description: "The image to upload.", type: "attachment", required: true },
				{ name: "name", description: "The name for the sticker.", type: "string", required: true, maxLength: 30 },
				{ name: "tags", description: "The related emoji, used as the sticker's tag.", type: "string" },
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const file = interaction.options.getAttachment("sticker");
				if (file === null) throw new UserFacingError("Attach an image to use as the sticker.");
				if (file.size > STICKER_MAX_BYTES) {
					throw new UserFacingError("A sticker can be 512 KB at most. Upload a smaller file.");
				}

				const name = nameOption(interaction);

				await interaction.deferReply();
				const created = await added(
					() =>
						guild.stickers.create({
							file: file.url,
							name,
							tags: interaction.options.getString("tags") ?? "⭐",
							reason: `Added by ${interaction.user.username}`,
						}),
					"A sticker is a PNG, APNG or GIF of 512 KB at most.",
				);

				await reply(interaction, {
					embeds: [
						embed({
							category: "moderation",
							title: "Sticker added",
							description: `**${created.name}** was added to the server.`,
						}),
					],
				});
			},
		},
	],
});
