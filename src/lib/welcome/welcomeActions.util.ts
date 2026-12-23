import {
	type AttachmentBuilder,
	type EmbedBuilder,
	type Guild,
	type GuildMember,
	PermissionFlagsBits,
} from "discord.js";
import { LIMITS } from "@config/constants";
import { type WelcomeSettings } from "@database/models/welcome.schema";
import { renderWelcomeCard } from "@lib/canvas/welcomeCard.util";
import { canPostIn } from "@lib/discord/channels.util";
import { embed } from "@lib/discord/embeds.util";
import { escapeMarkdown, truncate } from "@lib/format/format.util";
import { type WelcomeConfig } from "@lib/welcome/welcome.types";
import { fillPost } from "@lib/welcome/welcome.util";
import { type WelcomeStyle } from "@testify/shared";

/** The greeting, built once for the join event, the Preview button and `/welcome test`. */

interface Greeting {
	content?: string;
	embeds?: EmbedBuilder[];
	files?: AttachmentBuilder[];
	allowedMentions: { users: string[] };
}

export function postNeeds(style: WelcomeStyle): bigint[] {
	if (style === "text") return [];
	return [style === "card" ? PermissionFlagsBits.AttachFiles : PermissionFlagsBits.EmbedLinks];
}

export function canGreet(guild: Guild, config: Pick<WelcomeConfig, "channelId" | "style"> | null): boolean {
	return config === null || canPostIn(guild, config.channelId, postNeeds(config.style));
}

export async function greetingFor(
	member: GuildMember,
	config: Pick<WelcomeConfig, "message" | "style">,
	settings: Pick<WelcomeSettings, "background"> | null,
	memberCount: number = member.guild.memberCount,
): Promise<Greeting> {
	const message = fillPost(config.message, {
		mention: `<@${member.id}>`,
		username: member.user.username,
		serverName: member.guild.name,
		memberCount,
	});

	// Only the member being greeted is ever pinged, whatever the template says.
	const allowedMentions = { users: [member.id] };

	// A name fills each placeholder, so a long template can grow past what one message holds.
	if (config.style === "text") return { content: truncate(message, LIMITS.messageContent), allowedMentions };

	if (config.style === "embed") {
		return {
			embeds: [
				embed({
					category: "community",
					title: `Welcome to ${escapeMarkdown(member.guild.name)}`,
					description: message,
					thumbnail: member.user.displayAvatarURL({ size: 256 }),
				}),
			],
			content: `<@${member.id}>`,
			allowedMentions,
		};
	}

	const card = await renderWelcomeCard({
		displayName: member.displayName,
		avatarUrl: member.user.displayAvatarURL({ extension: "png", size: 256 }),
		serverName: member.guild.name,
		memberCount,
		background: settings?.background?.data ?? null,
	});

	return { content: truncate(message, LIMITS.messageContent), files: [card], allowedMentions };
}
