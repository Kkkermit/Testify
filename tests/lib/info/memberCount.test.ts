import { countMembers, readMemberCounts } from "@lib/info/memberCount.util";
import { createMockGuild, mockCollection } from "@tests/helpers/mocks";

const NOW = 1_800_000_000_000;

const person = (joinedAgo: number | null, bot = false) => ({
	user: { bot },
	joinedTimestamp: joinedAgo === null ? null : NOW - joinedAgo,
});

describe("countMembers", () => {
	/** Without the members intent the cache holds only some members, and Discord's own total is the true one. */
	it("takes the total from Discord rather than from the members it could see", () => {
		expect(countMembers(500, [person(1_000, true)], NOW)).toMatchObject({ total: 500, people: 499, bots: 1 });
	});

	it("never reports fewer than no people", () => {
		expect(countMembers(0, [person(1_000, true)], NOW).people).toBe(0);
	});
});

/** Discord answers one request for the whole list every thirty seconds, so a second look must not need another. */
it("asks for the member list only while some of it is missing", async () => {
	const fetch = jest.fn(() => Promise.resolve());
	const guild = createMockGuild({
		memberCount: 2,
		members: { cache: mockCollection([["1", person(1_000)]]), fetch },
	} as never);

	await readMemberCounts(guild, NOW);
	guild.members.cache.set("2", person(1_000, true) as never);

	expect(await readMemberCounts(guild, NOW)).toMatchObject({ total: 2, people: 1, bots: 1, joinedDay: 2 });
	expect(fetch).toHaveBeenCalledTimes(1);
});
