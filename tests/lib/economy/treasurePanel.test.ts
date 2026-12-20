import { normaliseTreasure } from "@lib/economy/treasureActions.util";
import { treasurePanel } from "@lib/economy/treasurePanel.util";

const CONFIGURED = {
	guildId: "g1",
	isEnabled: true,
	minMessages: 20,
	maxMessages: 60,
	minAmount: 25,
	maxAmount: 900,
	cooldownMs: 300_000,
	lastModifiedBy: "u1",
} as never;

describe("treasurePanel", () => {
	/** It told an unconfigured server to press Toggle, a button the panel does not have. */
	it("names the button that switches drops on when nothing is set up", () => {
		const panel = treasurePanel(normaliseTreasure(null));
		const named = /\*\*(.+?)\*\*/.exec(panel.embeds[0]?.data.description ?? "")?.[1];
		const labels = panel.components.flatMap((row) =>
			row.components.map((component) => ("label" in component.data ? component.data.label : undefined)),
		);

		expect(labels).toContain(named);
	});

	it("stays inside Discord's five-buttons-per-row limit", () => {
		for (const row of treasurePanel(normaliseTreasure(CONFIGURED)).components) {
			expect(row.components.length).toBeLessThanOrEqual(5);
		}
	});
});
