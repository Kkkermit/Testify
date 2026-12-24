import { type HoneypotOverview } from "@testify/shared";
import { honeypotSummary } from "@/features/honeypot/honeypot.utils";
import { t } from "@/test/english";
import { honeypotOverview } from "@/test/fixtures/moderation";

describe("honeypotSummary", () => {
	/** The page's one statement of whether anybody is caught, so what stops it outranks what it would do. */
	it("leads with whatever stops the trap, and only then says what happens to whoever falls in", () => {
		const said = (settings: Partial<HoneypotOverview>, gone = false): string =>
			honeypotSummary({ ...honeypotOverview, ...settings }, "#trap", gone, t);

		expect(said({ channelId: null, canBan: false })).toBe("The trap is not set, because it has no channel yet.");
		expect(said({ canBan: false }, true)).toMatch(/its channel has been deleted/);
		expect(said({ enabled: false, canBan: false })).toBe("The trap in #trap is off, so nobody is caught there.");
		expect(said({ usedBy: { key: "counting", label: "" }, canBan: false })).toMatch(
			/nobody is removed .* Counting uses/,
		);
		expect(said({ canBan: false })).toMatch(/is on, but it can’t catch anybody/);
		expect(said({ isOpen: false })).toMatch(/is on, but it can’t catch anybody/);
		expect(said({ canInvite: false })).toMatch(/removed .* with no link to come back/);
		expect(said({})).toMatch(/removed, .* sent a link to come back/);
	});
});
