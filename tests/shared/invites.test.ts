import { type InviteSnapshot, newUses } from "@testify/shared";

const snap = (uses: number): InviteSnapshot => ({ uses, inviterId: "1", inviterName: "kermit" });

describe("newUses", () => {
	it("counts what every invite went up by, and nothing for one that did not", () => {
		const before = new Map([
			["abc", snap(3)],
			["def", snap(1)],
		]);

		expect(
			newUses(
				before,
				new Map([
					["abc", snap(4)],
					["def", snap(1)],
				]),
			),
		).toEqual(new Map([["abc", 1]]));
		expect(
			newUses(
				before,
				new Map([
					["abc", snap(5)],
					["def", snap(2)],
				]),
			),
		).toEqual(
			new Map([
				["abc", 2],
				["def", 1],
			]),
		);
		expect(newUses(before, new Map(before)).size).toBe(0);
	});

	it("counts a new invite used before it was seen, and one Discord deleted on its last use", () => {
		const before = new Map([["abc", snap(3)]]);

		expect(
			newUses(
				before,
				new Map([
					["abc", snap(3)],
					["new", snap(1)],
				]),
			),
		).toEqual(new Map([["new", 1]]));
		expect(
			newUses(
				new Map([
					["abc", snap(3)],
					["once", snap(0)],
				]),
				new Map([["abc", snap(3)]]),
			),
		).toEqual(new Map([["once", 1]]));
	});
});
