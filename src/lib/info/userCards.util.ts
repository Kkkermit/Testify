import { ButtonStyle, type Collection, type EmbedBuilder, type GuildMember, type Role, type User } from "discord.js";
import { customId } from "@core/button";
import { button, row } from "@lib/discord/components.util";
import { type RenderedScreen } from "@lib/discord/discord.types";
import { embed } from "@lib/discord/embeds.util";
import { discordMoment, discordTime, escapeMarkdown, inlineCode, profileLink } from "@lib/format/format.util";
import { timedOutUntil } from "@lib/moderation/moderationActions.util";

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

const when = (at: Date): string => `${discordTime(at, "D")} (${discordTime(at, "R")})`;

/** Lines rather than fields, which a phone stacks one under another. */
export function userInfoEmbed(user: User, member: GuildMember | null): EmbedBuilder {
	const facts: [label: string, value: string | null][] = [
		["Account made", when(user.createdAt)],
		...(member === null ? [] : memberFacts(member)),
	];
	const roles = member === null ? null : listRoles(member.roles.cache, member.guild.id);

	return embed({
		category: "info",
		title: escapeMarkdown(user.displayName),
		description: [
			`${profileLink(user.id, user.username)} · \`${user.id}\`${user.bot ? " · Bot" : ""}`,
			"",
			...facts.flatMap(([label, value]) => (value === null ? [] : [`**${label}:** ${value}`])),
		].join("\n"),
		...(roles === null ? {} : { fields: [{ name: `Roles (${String(roles.count)})`, value: roles.text }] }),
		thumbnail: user.displayAvatarURL({ size: 512 }),
	});
}

function memberFacts(member: GuildMember): [label: string, value: string | null][] {
	const until = timedOutUntil(member);
	return [
		["Joined", member.joinedAt === null ? "Unknown" : when(member.joinedAt)],
		["Nickname", member.nickname === null ? null : inlineCode(member.nickname)],
		["Boosting since", member.premiumSince === null ? null : when(member.premiumSince)],
		["Timed out until", until === null ? null : discordMoment(new Date(until))],
	];
}

export function userInfoCard(user: User, member: GuildMember | null, viewerId: string): RenderedScreen {
	return {
		embeds: [userInfoEmbed(user, member)],
		components: [userScreensRow(user.id, "info", viewerId)],
	};
}
