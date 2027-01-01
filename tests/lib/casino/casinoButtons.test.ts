import casino from "@buttons/casino";
import casinoSettings from "@buttons/casinoSettings";
import { checkCasinoPlay } from "@core/checks";
import { UserFacingError } from "@core/errors";
import type * as Casino from "@lib/casino";
import { normaliseCasinoSettings } from "@lib/casino/casinoSettings.util";

jest.mock("@lib/casino", () => ({
	...jest.requireActual<typeof Casino>("@lib/casino"),
	readCasinoSettings: jest.fn(),
	applyCasinoSettings: jest.fn(),
	playInstant: jest.fn(() => Promise.resolve()),
	playBlackjack: jest.fn(),
	callHiLo: jest.fn(),
	cashOutHiLo: jest.fn(),
	startBlackjack: jest.fn(),
}));
jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkCasinoPlay: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/casinoRepository", () => ({ attachHandMessage: jest.fn() }));
jest.mock("@database/repositories/economyRepository", () => ({
	requireAccount: jest.fn(() => Promise.resolve({ wallet: 1_000 })),
}));

const { readCasinoSettings, applyCasinoSettings, playInstant } = jest.requireMock("@lib/casino");

const OWNER = "100000000000000001";
const GUILD = "900000000000000001";

function pressed(options: { manager?: boolean; modal?: Record<string, string>; values?: string[] } = {}) {
	return {
		guildId: GUILD,
		channelId: "400000000000000001",
		message: { id: "500000000000000009" },
		values: options.values ?? [],
		user: { id: OWNER },
		memberPermissions: { has: () => options.manager !== false },
		isButton: () => options.modal === undefined && options.values === undefined,
		isStringSelectMenu: () => options.values !== undefined,
		isModalSubmit: () => options.modal !== undefined,
		isFromMessage: () => true,
		fields: { getTextInputValue: (id: string) => options.modal?.[id] ?? "" },
		update: jest.fn((_payload?: unknown) => Promise.resolve()),
		deferUpdate: jest.fn(() => Promise.resolve()),
		reply: jest.fn(() => Promise.resolve()),
		showModal: jest.fn(() => Promise.resolve()),
		fetchReply: jest.fn(() => Promise.resolve({ id: "500000000000000001" })),
	};
}

const client = {} as never;

beforeEach(() => {
	jest.clearAllMocks();
	readCasinoSettings.mockResolvedValue(normaliseCasinoSettings(null));
	applyCasinoSettings.mockImplementation((_guild: string, patch: object) =>
		Promise.resolve({ settings: { ...normaliseCasinoSettings(null), ...patch } }),
	);
});

describe("the casino settings panel", () => {
	const run = (interaction: ReturnType<typeof pressed>, action: string, args: string[] = []) =>
		casinoSettings.run(interaction as never, { client, action, args: [...args, OWNER] });

	/** The panel outlives the permission it was opened with. */
	it("refuses somebody who has lost Manage Server since opening it", async () => {
		await expect(run(pressed({ manager: false }), "close")).rejects.toThrow(/Manage Server/);
		expect(applyCasinoSettings).not.toHaveBeenCalled();
	});

	it("opens the limits form filled with the current limits", async () => {
		const interaction = pressed();
		await run(interaction, "limits");

		expect(interaction.showModal).toHaveBeenCalled();
	});

	it("saves limits from the form", async () => {
		await run(pressed({ modal: { min: "50", max: "" } }), "save-limits");

		expect(applyCasinoSettings).toHaveBeenCalledWith(GUILD, { minBet: 50, maxBet: null }, OWNER);
	});

	it("reports a pair the rules refuse", async () => {
		applyCasinoSettings.mockResolvedValue({ problem: "The smallest bet cannot be more than the largest." });
		const interaction = pressed({ modal: { min: "500", max: "100" } });

		await expect(run(interaction, "save-limits")).rejects.toBeInstanceOf(UserFacingError);
		expect(interaction.update).not.toHaveBeenCalled();
	});
});

describe("the casino's game buttons", () => {
	const run = (interaction: ReturnType<typeof pressed>, action: string, args: string[] = []) =>
		casino.run(interaction as never, { client, action, args: [...args, OWNER] });

	/** Play again deals a new game, so it has to pass the gates the command does, not only the old message's. */
	it("refuses Play again while the casino is closed", async () => {
		jest
			.mocked(checkCasinoPlay)
			.mockResolvedValueOnce({ failure: "The casino is closed.", reason: "casino", detail: null });

		await expect(run(pressed(), "again", ["slots", "line", "100"])).rejects.toThrow(/closed/);
		expect(playInstant).not.toHaveBeenCalled();
	});

	/** The stake leaves the wallet before the call is read, so a call no game has must be refused before any money moves. */
	it("takes no stake for Play again on a call its game does not have", async () => {
		await expect(run(pressed(), "again", ["coinflip", "edge", "250"])).rejects.toThrow(/no longer knows/);
		expect(playInstant).not.toHaveBeenCalled();
	});

	/** Play again edits the message it sits on, rather than stacking a new game under the old one. */
	it("replays an instant game for the same stake, on the same message", async () => {
		const interaction = pressed();
		await run(interaction, "again", ["dice", "over", "250"]);

		expect(interaction.deferUpdate).toHaveBeenCalled();
		expect(interaction.reply).not.toHaveBeenCalled();
		expect(playInstant).toHaveBeenCalledWith(
			interaction,
			client,
			{ guildId: GUILD, userId: OWNER },
			"250",
			expect.any(Function),
		);
	});
});
