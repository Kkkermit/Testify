import { type Guild, type GuildMember, PermissionFlagsBits, type Role } from "discord.js";
import { toError } from "@core/errors";
import { type Logger } from "@core/logger";
import { canPostIn } from "@lib/discord/channels.util";
import { type RewardOutcome, type LevelConfig } from "@lib/levelling/levelling.types";
import { rewardChangeFor } from "@lib/levelling/levelling.util";

/** Handing out level reward roles, for the message handler and the commands that set a level. */

export function canAnnounce(guild: Guild, config: LevelConfig): boolean {
	return config.levelUpChannelId === null || canPostIn(guild, config.levelUpChannelId);
}

const noChange = (): RewardOutcome => ({ added: [], removed: [], skipped: [] });

export async function applyLevelRewards(
	member: GuildMember,
	config: LevelConfig,
	level: number,
	logger?: Logger,
): Promise<RewardOutcome> {
	if (config.rewards.length === 0) return noChange();

	const change = rewardChangeFor(config, level, [...member.roles.cache.keys()]);
	if (change.add.length === 0 && change.remove.length === 0) return noChange();

	const me = member.guild.members.me;
	if (me?.permissions.has(PermissionFlagsBits.ManageRoles) !== true) {
		logger?.warn(
			{ guildId: member.guild.id },
			"[LEVELLING] Cannot hand out level rewards without the Manage Roles permission. Grant it, or clear the rewards.",
		);

		return { ...noChange(), skipped: [...change.add, ...change.remove] };
	}

	const ceiling = me.roles.highest.position;
	const outcome = noChange();

	const usable = (roleId: string): Role | null => {
		const role = member.guild.roles.cache.get(roleId) ?? null;
		if (role === null || role.managed || role.position >= ceiling) {
			outcome.skipped.push(roleId);
			return null;
		}

		return role;
	};

	for (const roleId of change.add) {
		const role = usable(roleId);
		if (role === null) continue;

		try {
			await member.roles.add(role, `Reached level ${level}`);
			outcome.added.push(roleId);
		} catch (error) {
			logger?.warn({ err: toError(error), roleId }, "[LEVELLING] Failed to add a level reward role");
			outcome.skipped.push(roleId);
		}
	}

	for (const roleId of change.remove) {
		const role = usable(roleId);
		if (role === null) continue;

		try {
			await member.roles.remove(role, `Superseded at level ${level}`);
			outcome.removed.push(roleId);
		} catch (error) {
			logger?.warn({ err: toError(error), roleId }, "[LEVELLING] Failed to remove a superseded reward role");
			outcome.skipped.push(roleId);
		}
	}

	return outcome;
}
