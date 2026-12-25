import { type Guild, type GuildMember, PermissionFlagsBits, type User } from "discord.js";
import { type Context, Hono } from "hono";
import { auditChange } from "@api/audit";
import { actorOf, type ApiBindings, guildOf, opensArea, readerOf, sessionOf } from "@api/context";
import { badRequest, featureOff, forbidden, notFound } from "@api/errors";
import { askingMember, memberOrNull } from "@api/guildCache";
import { holdsPermission, requireBotPermission, requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { directory } from "@api/routes/memberDirectory";
import { parseBody, parseParams, parseQuery } from "@api/validate";
import { MINUTE_MS } from "@config/constants";
import { changeLevel, changeMoney, readBoard, readMemberDetail } from "@lib/economy";
import { formatNumber, problemText } from "@lib/format";
import {
	banUser,
	blockText,
	containsProfanity,
	kickMember,
	moderationProblem,
	removeTimeout,
	timeoutMember,
	revokeSoftban,
} from "@lib/moderation";
import { memberRoles, setMemberRoles } from "@lib/roles";
import {
	banBody,
	boardQuery,
	confirmsName,
	idFromQuery,
	kickBody,
	levelBody,
	type MemberDetail,
	type MemberMatch,
	memberParams,
	memberRolesBody,
	memberSearchQuery,
	moneyBody,
	moneyProblem,
	nicknameBody,
	timeoutBody,
} from "@testify/shared";

export const members = new Hono<ApiBindings>();

members.use("*", requireGuild);

// Before `/:userId`, which would otherwise read "bulk" as a member id.
members.route("/", directory);

members.get("/leaderboard", async (context) => {
	const { board, page, sort, scope } = parseQuery(context, boardQuery);
	if (context.get("client").featuresOff.has(board === "economy" ? "economy" : "levelling")) throw featureOff();
	const guildIds = [...context.get("client").guilds.cache.keys()];

	return context.json(
		await readBoard(guildOf(context), board, page, sessionOf(context).userId, { sort, scope, guildIds }),
	);
});

/** `fresh` skips the cache, which a timeout, a nickname or a role change made through the bot leaves out of date. */
async function memberAndModerator(
	context: Context<ApiBindings>,
	fresh = false,
): Promise<{
	guild: Guild;
	userId: string;
	member: GuildMember | null;
	user: User | null;
	moderator: GuildMember | null;
}> {
	const guild = guildOf(context);
	const { userId } = parseParams(context, memberParams);

	const [member, moderator] = await Promise.all([
		// The change is made by now, so Discord failing here must not answer as though it had not been.
		fresh
			? guild.members.fetch({ user: userId, force: true }).catch(() => guild.members.cache.get(userId) ?? null)
			: memberOrNull(guild, userId),
		askingMember(context),
	]);

	const user =
		member?.user ??
		(await context
			.get("client")
			.users.fetch(userId)
			.catch(() => null));

	return { guild, userId, member, user, moderator };
}

async function detail(context: Context<ApiBindings>, fresh = false): Promise<MemberDetail> {
	const people = await memberAndModerator(context, fresh);

	const found = await readMemberDetail({ ...people, botId: context.get("client").user?.id });

	// `/warn list` asks Moderate Members and a softban is Ban Members' to see, so a manager without them sees neither.
	// Warnings are the Warnings screen's, so access that does not include it leaves them out here too.
	const off = context.get("client").featuresOff;
	return {
		...found,
		economy: off.has("economy") ? null : found.economy,
		levels: off.has("levelling") ? null : found.levels,
		invite: off.has("invites") ? null : found.invite,
		warnings:
			holdsPermission(context, PermissionFlagsBits.ModerateMembers) && opensArea(context, "warnings")
				? found.warnings
				: null,
		softban: holdsPermission(context, PermissionFlagsBits.BanMembers) ? found.softban : null,
	};
}

/** The moderation commands' own hierarchy check, run before every write; the greyed button is only a courtesy. */
async function actOn(context: Context<ApiBindings>): Promise<{ current: MemberDetail; member: GuildMember }> {
	const people = await memberAndModerator(context);
	const { member } = people;
	const current = await readMemberDetail({ ...people, botId: context.get("client").user?.id });

	if (current.moderationProblem !== null || member === null) {
		throw forbidden("cannot_moderate", current.moderationProblem ?? "They are no longer in this server.");
	}

	return { current, member };
}

/** Registered before `/:userId`, which would otherwise read "search" as a member id and refuse it. */
members.get("/search", async (context) => {
	const { q } = parseQuery(context, memberSearchQuery);
	const guild = guildOf(context);
	const id = idFromQuery(q);
	const found =
		id === null
			? [...(await guild.members.search({ query: q, limit: 10 })).values()]
			: [await memberOrNull(guild, id)].filter((member) => member !== null);

	const matches: MemberMatch[] = found
		.filter((member) => !member.user.bot)
		.map((member) => ({
			userId: member.id,
			displayName: member.displayName,
			username: member.user.username,
			avatarUrl: member.displayAvatarURL({ size: 64 }),
		}));

	return context.json(matches);
});

members.get("/:userId", async (context) => context.json(await detail(context)));

// Role rewards follow the level, so this asks what `/give` does.
members.patch("/:userId/level", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const { current, member } = await actOn(context);
	const body = await parseBody(context, levelBody);
	const client = context.get("client");

	const change = body.level === undefined ? { xp: body.xp ?? 0 } : { level: body.level };
	const result = await changeLevel(guildOf(context), member, change, client.logger);

	await auditChange(context, {
		action: "member.level",
		summary:
			body.level === undefined
				? `Gave ${current.username} ${String(body.xp ?? 0)} XP`
				: `Set ${current.username} to level ${String(body.level)}`,
		after: { level: result.level, xp: result.xp, rolesAdded: result.rewards.added.length },
	});

	return context.json(await detail(context));
});

// `/give` and `/reset` both ask for Administrator, so writing a balance by hand does too.
members.patch("/:userId/money", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const { current, member } = await actOn(context);
	const { purse, delta } = await parseBody(context, moneyBody);

	const held = purse === "wallet" ? (current.economy?.wallet ?? 0) : (current.economy?.bank ?? 0);
	const problem = moneyProblem(delta, purse, held);
	if (problem !== null) throw badRequest(problemText(problem));

	await changeMoney(guildOf(context).id, member.id, purse, delta);
	await auditChange(context, {
		action: "member.money",
		summary: `${delta > 0 ? "Added" : "Took"} ${formatNumber(Math.abs(delta))} ${delta > 0 ? "to" : "from"} ${current.username}'s ${purse}`,
		before: { [purse]: held },
	});

	return context.json(await detail(context));
});

const CONFIRM_REFUSED = "Type their username or their Discord ID exactly to confirm.";

members.post("/:userId/kick", requirePermission(PermissionFlagsBits.KickMembers), async (context) => {
	const { current, member } = await actOn(context);
	const body = await parseBody(context, kickBody);
	if (!confirmsName(body.confirm, current.username, current.userId)) throw badRequest(CONFIRM_REFUSED);

	const { notified } = await kickMember(guildOf(context), member, actorOf(context), body.reason);
	await auditChange(context, {
		action: "member.kick",
		summary: `Kicked ${current.username}`,
		after: { reason: body.reason, notified },
	});

	return context.json(await detail(context));
});

/** Unlike a kick, this reaches somebody who has already left, so the hierarchy check only applies to a member. */
members.post(
	"/:userId/ban",
	requirePermission(PermissionFlagsBits.BanMembers),
	requireBotPermission(PermissionFlagsBits.BanMembers),
	async (context) => {
		const { guild, member, user, moderator } = await memberAndModerator(context);
		const body = await parseBody(context, banBody);

		if (member !== null) {
			const problem =
				moderator === null
					? blockText("notMember")
					: moderationProblem(moderator, member, context.get("client").user?.id);
			if (problem !== null) throw forbidden("cannot_moderate", problem);
		}

		if (user === null) throw notFound("user_not_found", "Discord does not know that account.");
		if (!confirmsName(body.confirm, user.username, user.id)) throw badRequest(CONFIRM_REFUSED);

		const { notified } = await banUser(guild, user, member, actorOf(context), body.reason, body.deleteDays);
		await auditChange(context, {
			action: "member.ban",
			summary: `Banned ${user.username}`,
			after: { reason: body.reason, deleteDays: body.deleteDays, notified },
		});

		return context.json(await detail(context));
	},
);

/** Skips the hierarchy check: a softbanned user is not a member and has no roles to compare. */
members.delete(
	"/:userId/softban",
	requirePermission(PermissionFlagsBits.BanMembers),
	requireBotPermission(PermissionFlagsBits.BanMembers),
	async (context) => {
		const guild = guildOf(context);
		const { userId } = parseParams(context, memberParams);
		if (!(await revokeSoftban(guild, userId, actorOf(context)))) {
			throw notFound("softban_not_found", "There is no active softban for them.");
		}
		await auditChange(context, { action: "member.softban.revoke", summary: "Lifted a softban early" });

		return context.json(await detail(context));
	},
);

members.post("/:userId/timeout", requirePermission(PermissionFlagsBits.ModerateMembers), async (context) => {
	const { current, member } = await actOn(context);
	const body = await parseBody(context, timeoutBody);
	if (!confirmsName(body.confirm, current.username, current.userId)) throw badRequest(CONFIRM_REFUSED);

	const { notified } = await timeoutMember(
		guildOf(context),
		member,
		actorOf(context),
		body.minutes * MINUTE_MS,
		body.reason,
	);
	await auditChange(context, {
		action: "member.timeout",
		summary: `Timed out ${current.username}`,
		after: { minutes: body.minutes, reason: body.reason, notified },
	});

	return context.json(await detail(context, true));
});

members.delete("/:userId/timeout", requirePermission(PermissionFlagsBits.ModerateMembers), async (context) => {
	const { current, member } = await actOn(context);

	await removeTimeout(guildOf(context), member, actorOf(context), "Lifted from the dashboard");
	await auditChange(context, { action: "member.timeout.lift", summary: `Lifted ${current.username}'s timeout` });

	return context.json(await detail(context, true));
});

// `/nickname` asks Manage Nicknames of the person and the bot; the hierarchy check is what Discord would ask too.
members.patch(
	"/:userId/nickname",
	requirePermission(PermissionFlagsBits.ManageNicknames),
	requireBotPermission(PermissionFlagsBits.ManageNicknames),
	async (context) => {
		const { current, member } = await actOn(context);
		const { nickname } = await parseBody(context, nicknameBody);

		if (nickname !== null && containsProfanity(nickname)) throw badRequest("That nickname is not allowed here.");
		if (!member.manageable)
			throw forbidden("cannot_moderate", "Their highest role is at or above mine, so I cannot rename them.");

		await member.setNickname(nickname, `Changed by ${actorOf(context).name}`);
		await auditChange(context, {
			action: "member.nickname",
			summary: nickname === null ? `Cleared ${current.username}'s nickname` : `Renamed ${current.username}`,
			before: { nickname: current.nickname },
			after: { nickname },
		});

		return context.json(await detail(context, true));
	},
);

const manageRoles = requirePermission(PermissionFlagsBits.ManageRoles);

members.get("/:userId/roles", manageRoles, async (context) => {
	const { guild, member } = await memberAndModerator(context);
	if (member === null) throw notFound("member_not_found", "They are no longer in this server.");

	return context.json(memberRoles(guild, member, readerOf(context)));
});

members.put("/:userId/roles", manageRoles, async (context) => {
	const { guild, member } = await memberAndModerator(context);
	if (member === null) throw notFound("member_not_found", "They are no longer in this server.");
	const { roleIds } = await parseBody(context, memberRolesBody);
	const reader = readerOf(context);

	const {
		added,
		removed,
		member: updated,
	} = await setMemberRoles(guild, member, roleIds, reader, actorOf(context).name);
	await auditChange(context, {
		action: "member.roles",
		summary: `Changed ${member.user.username}'s roles`,
		after: { added, removed },
	});

	return context.json(memberRoles(guild, updated, reader));
});
