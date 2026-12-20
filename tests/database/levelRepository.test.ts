import { LEVELLING } from "@config/constants";
import {
	addXp,
	awardXp,
	getLevelLeaderboard,
	getLevelStanding,
	getRank,
	getUserLevel,
	levelFromXp,
	resetGuildLevels,
	setLevel,
} from "@database/repositories/levelRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const BOB = "333333333333333333";

describe("the levelling curve", () => {
	it("starts everyone at level zero", () => {
		expect(levelFromXp(0)).toBe(0);
	});

	it("gets harder as the level goes up", () => {
		const step = (level: number): number => LEVELLING.xpForLevel(level + 1) - LEVELLING.xpForLevel(level);

		expect(step(1)).toBeLessThan(step(9));
	});

	it("agrees with itself in both directions", () => {
		for (const level of [1, 5, 12, 30]) expect(levelFromXp(LEVELLING.xpForLevel(level))).toBeGreaterThanOrEqual(level);
	});

	it("puts XP one short of a level on the level below", () => {
		for (const level of [1, 5, 12, 30, 9_000]) expect(levelFromXp(LEVELLING.xpForLevel(level) - 1)).toBe(level - 1);
		expect(levelFromXp(-50)).toBe(0);
	});

	/** `/give xp` takes up to 2^53 a time and is run on every message after, so counting up level by level froze the bot. */
	it("works out a level in a few steps however much XP there is", () => {
		let steps = 0;
		const cost = jest.spyOn(LEVELLING, "xpForLevel").mockImplementation((level: number) => {
			steps += 1;
			if (steps > 100) throw new Error("counted up level by level");
			return level * level * 100;
		});

		try {
			expect(levelFromXp(Number.MAX_SAFE_INTEGER * 1_000)).toBe(
				Math.floor(Math.sqrt((Number.MAX_SAFE_INTEGER * 1_000) / 100)),
			);
			expect(levelFromXp(Number.POSITIVE_INFINITY)).toBe(0);
		} finally {
			cost.mockRestore();
		}
	});
});

describeWithMongo("levelRepository", () => {
	it("awards XP and reports when someone levels up", async () => {
		const first = await awardXp(GUILD, ALICE, 10);
		expect(first?.levelledUp).toBe(false);

		const jump = await addXp(GUILD, ALICE, 5_000);
		expect(jump.level).toBeGreaterThan(0);
	});

	it("holds XP back until the cooldown has passed", async () => {
		await awardXp(GUILD, BOB, 10);
		expect(await awardXp(GUILD, BOB, 10)).toBeNull();
	});

	it("ranks members by XP", async () => {
		await setLevel(GUILD, ALICE, 1);
		await setLevel(GUILD, BOB, 10);

		const [top] = await getLevelLeaderboard(GUILD, 10);
		expect(top?.userId).toBe(BOB);
		expect(await getRank(GUILD, BOB)).toBe(1);
		expect(await getLevelStanding(GUILD, ALICE)).toMatchObject({ level: 1, rank: 2 });
		expect(await getLevelStanding(GUILD, "444444444444444444")).toBeNull();
	});

	it("resets a server's levels", async () => {
		await setLevel(GUILD, ALICE, 5);
		expect(await resetGuildLevels(GUILD)).toBeGreaterThan(0);
		expect(await getUserLevel(GUILD, ALICE)).toBeNull();
	});
});
