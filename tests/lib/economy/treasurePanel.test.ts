import treasure from "@buttons/treasure";
import { parseCustomId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { saveTreasureConfig } from "@database/repositories/treasureRepository";
import { normaliseTreasure } from "@lib/economy/treasureActions.util";
import { treasurePanel, treasureResetPanel } from "@lib/economy/treasurePanel.util";
import { TREASURE_DEFAULTS } from "@testify/shared";
import { buttonsOf, idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/treasureRepository", () => ({
	getTreasureConfig: jest.fn(() => Promise.resolve(null)),
	saveTreasureConfig: jest.fn(() => Promise.resolve({})),
}));

const OWNER = "100000000000000001";
const GUILD = "900000000000000001";

function submitted(typed: Record<string, string>) {
	return {
		guild: { id: GUILD },
		user: { id: OWNER },
		memberPermissions: { has: () => true },
		isButton: () => false,
		isModalSubmit: () => true,
		isFromMessage: () => true,
		fields: { getTextInputValue: (id: string) => typed[id] ?? "" },
		update: jest.fn(() => Promise.resolve()),
	};
}

const save = (interaction: object, action: string): Promise<void> =>
	treasure.run(interaction as never, { client: {} as never, action, args: [OWNER] });

beforeEach(() => jest.clearAllMocks());

describe("the treasure settings", () => {
	/** It told an unconfigured server to press Toggle, a button the panel does not have. */
	it("name the button that switches drops on when nothing is set up", () => {
		const panel = treasurePanel(normaliseTreasure(null), OWNER);

		expect(textOf(panel)).toContain("**Turn on**");
		expect(buttonsOf(panel).map((control) => control.label)).toContain("Turn on");
	});

	it("name their owner on every control, so nobody else can press them", () => {
		const ids = [treasurePanel(normaliseTreasure(null), OWNER), treasureResetPanel(OWNER)].flatMap(idsOf);

		expect(ids.filter((id) => parseCustomId(id).args.at(-1) !== OWNER)).toEqual([]);
	});

	it("save a range typed into the form, and refuse one that will not do without saving", async () => {
		const interaction = submitted({ min: "20", max: "40" });
		await save(interaction, "save-messages");

		expect(saveTreasureConfig).toHaveBeenCalledWith(
			GUILD,
			expect.objectContaining({ minMessages: 20, maxMessages: 40, minAmount: TREASURE_DEFAULTS.minAmount }),
		);
		expect(textOf((interaction.update.mock.calls as unknown as [never][])[0]![0])).toContain("20–40");

		jest.clearAllMocks();
		await expect(save(submitted({ min: "9", max: "x" }), "save-amount")).rejects.toBeInstanceOf(UserFacingError);
		await expect(save(submitted({ minutes: "-5" }), "save-cooldown")).rejects.toBeInstanceOf(UserFacingError);
		expect(saveTreasureConfig).not.toHaveBeenCalled();
	});
});
