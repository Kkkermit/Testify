import { ChannelType, GuildExplicitContentFilter, GuildNSFWLevel, GuildVerificationLevel } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { embed, peopleById, reply } from "@lib/discord";
import { discordTime, escapeMarkdown, formatNumber, titleCase, truncate } from "@lib/format";
import { listRoles, readMemberCounts } from "@lib/info";

const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum];
const VOICE_TYPES = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];
const THREAD_TYPES = [ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread];

export default defineCommand({
	name: "server-info",
	description: "Displays information about this server.",
	category: "info",
	private: true,
	aliases: ["server", "guildinfo"],
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);

		await interaction.deferReply();
		const { total, people, bots } = await readMemberCounts(guild);

		const count = (types: ChannelType[]): number =>
			guild.channels.cache.filter((channel) => types.includes(channel.type)).size;

		const nameOf = await peopleById(interaction.client, [guild.ownerId]);
		const roles = listRoles(guild.roles.cache, guild.id);

		const builder = embed({
			category: "info",
			title: escapeMarkdown(guild.name),
			description: guild.description ?? undefined,
			fields: [
				{
					name: "General",
					value: [
						`📜 **Created** ${discordTime(guild.createdAt, "D")} (${discordTime(guild.createdAt, "R")})`,
						`💳 **ID** \`${guild.id}\``,
						`👑 **Owner** ${nameOf(guild.ownerId)}`,
						`🌍 **Language** ${localeName(guild.preferredLocale)}`,
						...(guild.vanityURLCode === null ? [] : [`💻 **Vanity URL** discord.gg/${guild.vanityURLCode}`]),
					].join("\n"),
				},
				{
					name: "Security",
					value: [
						`👀 **Explicit filter** ${titleCase(GuildExplicitContentFilter[guild.explicitContentFilter])}`,
						`🔞 **NSFW level** ${titleCase(GuildNSFWLevel[guild.nsfwLevel])}`,
						`🔒 **Verification** ${titleCase(GuildVerificationLevel[guild.verificationLevel])}`,
					].join("\n"),
					inline: true,
				},
				{
					name: `Members (${formatNumber(total)})`,
					value: [`👥 **People** ${formatNumber(people)}`, `🤖 **Bots** ${formatNumber(bots)}`].join("\n"),
					inline: true,
				},
				{
					name: "Boosts",
					value: [`📈 **Tier** ${guild.premiumTier}`, `💎 **Boosts** ${guild.premiumSubscriptionCount ?? 0}`].join(
						"\n",
					),
					inline: true,
				},
				{
					name: `Channels (${guild.channels.cache.size})`,
					value: [
						`💬 **Text** ${count(TEXT_TYPES)}`,
						`🔊 **Voice** ${count(VOICE_TYPES)}`,
						`🧵 **Threads** ${count(THREAD_TYPES)}`,
						`📑 **Categories** ${count([ChannelType.GuildCategory])}`,
					].join("\n"),
					inline: true,
				},
				{
					name: `Emojis & stickers (${guild.emojis.cache.size + guild.stickers.cache.size})`,
					value: [
						`📺 **Animated** ${guild.emojis.cache.filter((emoji) => emoji.animated).size}`,
						`🗿 **Static** ${guild.emojis.cache.filter((emoji) => !emoji.animated).size}`,
						`🏷 **Stickers** ${guild.stickers.cache.size}`,
					].join("\n"),
					inline: true,
				},
				{
					name: "Features",
					value: truncate(guild.features.map((feature) => `- ${titleCase(feature)}`).join("\n") || "None", 1_000),
					inline: true,
				},
				{
					name: `Roles (${roles.count})`,
					value: roles.text,
				},
			],
			...(guild.iconURL() !== null ? { thumbnail: guild.iconURL({ size: 1024 })! } : {}),
			...(guild.bannerURL() !== null ? { image: guild.bannerURL({ size: 1024 })! } : {}),
		});

		await reply(interaction, { embeds: [builder] });
	},
});

function localeName(locale: string): string {
	try {
		return new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? locale;
	} catch {
		return locale;
	}
}
