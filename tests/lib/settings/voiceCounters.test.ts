import { type Guild, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import voiceStats, { voiceStatsState } from "@buttons/voiceStats";
import { syncVoiceCounters } from "@lib/settings/voiceCounters.util";
import { createMockClient, createMockGuild, mockCollection } from "@tests/helpers/mocks";

jest.mock("@lib/settings/settingsReaders.util", () => ({ SETTING_READERS: {} }));
jest.mock("@database/repositories/voiceCounterRepository", () => ({
	getVoiceCounter: jest.fn(),
	setVoiceCounter: jest.fn(() => Promise.resolve()),
}));

const { getVoiceCounter, setVoiceCounter } = jest.requireMock("@database/repositories/voiceCounterRepository");

interface FakeChannel {
	name: string;
	setName: jest.Mock;
}

function guildWith(channels: Record<string, FakeChannel>, memberCount: number, bots: number): Guild {
	const members = Array.from({ length: bots }, (_unused, index) => [`bot${index}`, { user: { bot: true } }]) as [
		string,
		unknown,
	][];

	return createMockGuild({
		memberCount,
		channels: { cache: mockCollection(Object.entries(channels)) },
		members: { cache: mockCollection(members), fetch: jest.fn(() => Promise.resolve()) },
	} as never);
}

const channel = (name: string): FakeChannel => ({ name, setName: jest.fn(() => Promise.resolve()) });

describe("syncVoiceCounters", () => {
	/** A rename that changes nothing still costs one of two calls per ten minutes. */
	it("does not rename a channel that already reads correctly", async () => {
		const members = channel("Members: 5");
		getVoiceCounter.mockResolvedValue({ memberChannelId: "m", botChannelId: null });

		await syncVoiceCounters(createMockClient(), guildWith({ m: members }, 5, 0));

		expect(members.setName).not.toHaveBeenCalled();
	});

	/** Discord rate-limits renames to two per ten minutes, so this happens routinely. */
	it("logs and carries on when Discord refuses the rename", async () => {
		const members = channel("old");
		members.setName.mockRejectedValue(new Error("rate limited"));
		getVoiceCounter.mockResolvedValue({ memberChannelId: "m", botChannelId: null });

		const client = createMockClient({ logger: { debug: jest.fn() } } as never);

		await expect(syncVoiceCounters(client, guildWith({ m: members }, 5, 0))).resolves.toBeUndefined();
		expect(client.logger.debug).toHaveBeenCalled();
	});

	it("reads the whole member list before counting when only part of it is cached", async () => {
		const members = channel("old");
		getVoiceCounter.mockResolvedValue({ memberChannelId: "m", botChannelId: null });
		const guild = guildWith({ m: members }, 10, 0);
		jest.mocked(guild.members.fetch as jest.Mock).mockImplementation(() => {
			for (let index = 0; index < 4; index += 1) {
				guild.members.cache.set(`bot${index}`, { user: { bot: true } } as never);
			}
			return Promise.resolve();
		});

		await syncVoiceCounters(createMockClient(), guild);

		expect(members.setName).toHaveBeenCalledWith("Members: 6", expect.any(String));
	});

	it("reads and renames twice, not once a member, when a crowd joins", async () => {
		getVoiceCounter.mockClear();
		const members = channel("Members: 0");
		const guild = guildWith({ m: members }, 0, 0);
		members.setName.mockImplementation((name: string) => {
			members.name = name;
			return Promise.resolve();
		});
		getVoiceCounter.mockResolvedValue({ memberChannelId: "m", botChannelId: null });

		const joins = Array.from({ length: 50 }, () => {
			guild.memberCount += 1;
			return syncVoiceCounters(createMockClient(), guild);
		});
		await Promise.all(joins);

		expect(members.name).toBe("Members: 50");
		expect(members.setName.mock.calls.length).toBeLessThanOrEqual(2);
		expect(getVoiceCounter.mock.calls.length).toBeLessThanOrEqual(2);
	});

	it("never reports a negative member count", async () => {
		const members = channel("old");
		getVoiceCounter.mockResolvedValue({ memberChannelId: "m", botChannelId: null });

		await syncVoiceCounters(createMockClient(), guildWith({ m: members }, 1, 5));

		expect(members.setName).toHaveBeenCalledWith("Members: 0", expect.any(String));
	});
});

describe("the voice counters panel", () => {
	/** The two names would take turns overwriting each other, within Discord's two renames in ten minutes. */
	it("refuses one channel for both counts, and keeps what was there", async () => {
		getVoiceCounter.mockResolvedValue({ memberChannelId: "m", botChannelId: null });
		const interaction = {
			guild: guildWith({ m: channel("Members: 5") }, 5, 0),
			user: { id: "100000000000000001" },
			memberPermissions: new PermissionsBitField([PermissionFlagsBits.ManageGuild]),
			isMessageComponent: () => true,
			isChannelSelectMenu: () => true,
			values: ["m"],
		};

		await expect(
			voiceStats.run(interaction as never, { client: createMockClient(), action: "bots", args: [] }),
		).rejects.toThrow("already shows the other count");
		expect(setVoiceCounter).not.toHaveBeenCalled();
	});

	it("names a chosen channel it may not rename", async () => {
		getVoiceCounter.mockResolvedValue({ memberChannelId: "m", botChannelId: "b" });
		const guild = guildWith({ m: { ...channel("a"), manageable: true }, b: channel("b") } as never, 5, 0);

		expect((await voiceStatsState(guild)).stuck).toEqual(["b"]);
	});
});
