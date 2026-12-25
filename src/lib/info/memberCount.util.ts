import { type Guild, type GuildMember } from "discord.js";
import { DAY_MS, WEEK_MS } from "@config/constants";
import { type MemberCounts } from "@testify/shared";

type Counted = Pick<GuildMember, "joinedTimestamp"> & { user: { bot: boolean } };

/** People are the total less the bots, because the total is Discord's own count and the cache may not hold everyone. */
export function countMembers(total: number, members: Iterable<Counted>, now: number): MemberCounts {
	let bots = 0;
	let joinedDay = 0;
	let joinedWeek = 0;

	for (const member of members) {
		if (member.user.bot) bots += 1;
		if (member.joinedTimestamp === null) continue;

		const since = now - member.joinedTimestamp;
		if (since < DAY_MS) joinedDay += 1;
		if (since < WEEK_MS) joinedWeek += 1;
	}

	return { total, people: Math.max(0, total - bots), bots, joinedDay, joinedWeek };
}

/** Asks for the member list only while some are missing, which Discord allows once in thirty seconds for each server. */
export async function readMemberCounts(guild: Guild, now = Date.now()): Promise<MemberCounts> {
	const { cache } = guild.members;
	if (cache.size < guild.memberCount) await guild.members.fetch().catch(() => null);

	return countMembers(guild.memberCount, cache.values(), now);
}
