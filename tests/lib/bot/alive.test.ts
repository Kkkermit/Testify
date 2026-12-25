import { Collection } from "discord.js";
import { countDone, logAlive } from "@lib/bot/alive.util";
import { createMockClient } from "@tests/helpers/mocks";

const NOW = Date.parse("2026-01-01T12:00:00Z");

const clientWith = (overrides: Record<string, unknown>) =>
	createMockClient({
		logger: { info: jest.fn(), warn: jest.fn() },
		isReady: () => true,
		startedAt: NOW - 3 * 3_600_000,
		...overrides,
	} as never);

describe("logAlive", () => {
	it("says what the bot did in the hour, and counts the next hour from nothing", () => {
		const client = clientWith({});
		countDone("commands", 4);
		countDone("failed");
		countDone("reminder_sent");

		logAlive(client, NOW);
		logAlive(client, NOW);

		const [first, second] = jest.mocked(client.logger.info).mock.calls as unknown as [object, string][];
		expect(first?.[0]).toMatchObject({ commands: 4, failed: 1, reminder_sent: 1, gatewayPingMs: 42 });
		expect(first?.[1]).toContain("4 commands in the last hour, 1 failed");
		expect(second?.[0]).toMatchObject({ commands: 0, failed: 0 });
		expect(second?.[0]).not.toHaveProperty("reminder_sent");
	});

	it("warns when the process runs but Discord does not have it", () => {
		const client = clientWith({ ws: { ping: 42, shards: new Collection() } });

		logAlive(client, NOW);

		expect(client.logger.info).not.toHaveBeenCalled();
		expect(client.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({ gatewayPingMs: null }),
			expect.stringContaining("not connected to Discord"),
		);
	});
});
