import { parseCustomId } from "@core/button";
import { warnLadderPanel } from "@lib/moderation/warnLadderPanel.util";
import { WARN_LIMITS, type WarnStep } from "@testify/shared";
import { buttonsOf, componentCountOf, duplicateIds, idsOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";
const EXAMPLE: WarnStep[] = [
	{ action: "warn" },
	{ action: "timeout", minutes: 10 },
	{ action: "kick" },
	{ action: "ban" },
];

describe("warnLadderPanel", () => {
	/** Discord rejects a whole message past 40 components, so a full ladder has to fit with room to spare. */
	it("fits Discord's component limit at the most steps a server can set", () => {
		const full = Array.from({ length: WARN_LIMITS.maxSteps }, (): WarnStep => ({ action: "kick" }));

		expect(
			componentCountOf(warnLadderPanel({ steps: full, expireAfterDays: 30 }, OWNER, "A note.")),
		).toBeLessThanOrEqual(40);
	});

	/** The router compares the last argument with whoever pressed, so every control must end with the owner. */
	it("ends every custom ID with the person who opened it, and repeats none", () => {
		const rendered = warnLadderPanel({ steps: EXAMPLE, expireAfterDays: null }, OWNER);

		for (const id of idsOf(rendered)) expect(parseCustomId(id).args.at(-1)).toBe(OWNER);
		expect(duplicateIds(rendered)).toEqual([]);
	});

	it("stops adding at the limit and stops removing at none", () => {
		const full = Array.from({ length: WARN_LIMITS.maxSteps }, (): WarnStep => ({ action: "warn" }));
		const [addFull] = buttonsOf(warnLadderPanel({ steps: full, expireAfterDays: null }, OWNER));
		const [, popEmpty] = buttonsOf(warnLadderPanel({ steps: [], expireAfterDays: null }, OWNER));

		expect(addFull?.disabled).toBe(true);
		expect(popEmpty?.disabled).toBe(true);
	});
});
