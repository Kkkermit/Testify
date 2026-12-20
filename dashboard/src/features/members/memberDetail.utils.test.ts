import { type MemberDetail } from "@testify/shared";
import { clearConfirmed, memberSummary, softbanActive, warningSummary } from "@/features/members/memberDetail.utils";
import { t } from "@/test/english";

function detail(overrides: Partial<MemberDetail> = {}): MemberDetail {
	return {
		userId: "100000000000000002",
		displayName: "kate",
		username: "kate",
		avatarUrl: null,
		inGuild: true,
		isBot: false,
		joinedAt: "2026-01-04T00:00:00.000Z",
		nickname: null,
		timedOutUntil: null,
		roles: [],
		economy: null,
		levels: null,
		warnings: [],
		softban: null,
		invite: null,
		moderationProblem: null,
		...overrides,
	};
}

describe("softbanActive", () => {
	const softban = { reason: "Spam", moderatorId: "1", expiresAt: "2026-08-10T00:00:00.000Z" };

	/** The sweep job runs on a timer, so a lapsed record can outlive the restriction it describes. */
	it("is not active once the expiry has passed", () => {
		expect(softbanActive(detail({ softban }), Date.parse("2026-08-11T00:00:00.000Z"))).toBe(false);
	});
});

describe("warningSummary", () => {
	it("counts one warning and several", () => {
		const warnings = (count: number) =>
			Array.from({ length: count }, (_, index) => ({
				id: String(index),
				reason: "x",
				byId: "1",
				byTag: "a",
				at: "2026-08-01T00:00:00.000Z",
				edited: false,
				step: null,
				stepProblem: null,
				expired: false,
			}));

		expect([warningSummary(warnings(1), t), warningSummary(warnings(2), t)]).toEqual([
			"1 warning on record.",
			"2 warnings on record.",
		]);
	});
});

describe("clearConfirmed", () => {
	/** The whole point is that a click alone cannot delete a record, so anything else has to be refused. */
	it("refuses nothing typed, part of the username and somebody else's", () => {
		expect(["", "kat", "someone"].filter((typed) => clearConfirmed(typed, detail()))).toEqual([]);
	});
});

describe("memberSummary", () => {
	const now = Date.parse("2026-08-01T00:00:00.000Z");
	const warning = {
		id: "w1",
		reason: "Spam",
		byId: "1",
		byTag: "mod",
		at: "2026-07-01T00:00:00.000Z",
		edited: false,
		step: null,
		stepProblem: null,
		expired: false,
	};

	/** A softban outranks a warning count, and a timeout that has run out says nothing about today. */
	it("leads with the gravest state that is still true", () => {
		const rows = [
			memberSummary(
				detail({ softban: { reason: "Spam", moderatorId: "1", expiresAt: "2026-08-10T00:00:00.000Z" } }),
				t,
				now,
			),
			memberSummary(detail({ inGuild: false, joinedAt: null }), t, now),
			memberSummary(detail({ timedOutUntil: "2026-07-30T00:00:00.000Z" }), t, now),
			memberSummary(detail({ warnings: [warning] }), t, now),
		];

		expect(rows[0]).toMatch(/^Softbanned/);
		expect(rows[1]).toBe("They have left the server.");
		expect(rows[2]).toBe("In the server since 4 Jan 2026.");
		expect(rows[3]).toBe("In the server since 4 Jan 2026, with 1 warning on record.");
	});
});
