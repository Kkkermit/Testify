import {
	type APIEmbedField,
	ButtonStyle,
	type Collection,
	type EmbedBuilder,
	type GuildMember,
	type Role,
	type User,
} from "discord.js";
import { customId } from "@core/button";
import { button, row } from "@lib/discord/components.util";
import { type RenderedScreen } from "@lib/discord/discord.types";
import { embed } from "@lib/discord/embeds.util";
import { discordTime, escapeMarkdown } from "@lib/format/format.util";

/** Discord caps a field at 1,024 characters, which twenty role mentions stay well inside. */
const ROLES_SHOWN = 20;

/** Every role but @everyone, which shares the server's id: the highest first, and how many did not fit. */
export function listRoles(held: Collection<string, Role>, guildId: string): { count: number; text: string } {
	const roles = [...held.filter((role) => role.id !== guildId).values()].sort((a, b) => b.position - a.position);
	const shown = roles.slice(0, ROLES_SHOWN).join(" ");
	const left = roles.length - ROLES_SHOWN;

	return {
		count: roles.length,
		text: roles.length === 0 ? "None" : left > 0 ? `${shown} and ${String(left)} more` : shown,
	};
}

const SCREENS = { info: "User info", avatar: "Avatar", banner: "Banner" } as const;

/** What there is to see of somebody, with the screen on show marked. */
export function userScreensRow(
	userId: string,
	current: keyof typeof SCREENS,
	viewerId: string,
): RenderedScreen["components"][number] {
	return row(
		...Object.entries(SCREENS).map(([screen, label]) =>
			button({
				id: customId("userinfo", screen, userId, viewerId),
				label,
				style: screen === current ? ButtonStyle.Primary : ButtonStyle.Secondary,
				disabled: screen === current,
			}),
		),
	);
}

export function avatarEmbed(user: User): EmbedBuilder {
	const url = user.displayAvatarURL({ size: 1024 });
	return embed({ category: "info", title: `${escapeMarkdown(user.username)}'s avatar`, url, image: url });
}

export async function bannerEmbed(user: User): Promise<EmbedBuilder> {
	const fetched = await user.fetch(true);
	const url = fetched.bannerURL({ size: 1024 });

	if (url === null || url === undefined) {
		return embed({
			category: "info",
			title: `${escapeMarkdown(user.username)}'s banner`,
			description: "This user does not have a banner.",
		});
	}

	return embed({ category: "info", title: `${escapeMarkdown(user.username)}'s banner`, url, image: url });
}

/** The day, and how long ago under it, so a date reads at a glance and exactly. */
function when(at: Date): string {
	return `${discordTime(at, "D")}\n-# ${discordTime(at, "R")}`;
}

export function userInfoEmbed(user: User, member: GuildMember | null): EmbedBuilder {
	const fields: APIEmbedField[] = [
		{ name: "Username", value: escapeMarkdown(user.username), inline: true },
		{ name: "ID", value: `\`${user.id}\``, inline: true },
		{ name: "Bot", value: user.bot ? "Yes" : "No", inline: true },
		{ name: "Account created", value: when(user.createdAt), inline: true },
	];

	if (member) {
		const roles = listRoles(member.roles.cache, member.guild.id);
		const highest = member.roles.highest;

		fields.push(
			{ name: "Joined server", value: member.joinedAt ? when(member.joinedAt) : "Unknown", inline: true },
			// A nickname is whatever its member typed, a link included, and this card is the bot vouching for it.
			{ name: "Nickname", value: member.nickname === null ? "None" : escapeMarkdown(member.nickname), inline: true },
			{
				name: "Highest role",
				value: highest.id === member.guild.id ? "None" : highest.toString(),
				inline: true,
			},
			{
				name: `Roles (${String(roles.count)})`,
				value: roles.text,
			},
			{
				name: "Boosting since",
				value: member.premiumSince ? when(member.premiumSince) : "Not boosting",
				inline: true,
			},
		);
	}

	return embed({
		category: "info",
		title: escapeMarkdown(user.displayName),
		fields,
		thumbnail: user.displayAvatarURL({ size: 512 }),
		footer: `User ID: ${user.id}`,
	});
}

export function userInfoCard(user: User, member: GuildMember | null, viewerId: string): RenderedScreen {
	return {
		embeds: [userInfoEmbed(user, member)],
		components: [userScreensRow(user.id, "info", viewerId)],
	};
}
