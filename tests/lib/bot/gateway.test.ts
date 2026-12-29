import { Collection } from "discord.js";
import { warnIfOffline } from "@lib/bot/gateway.util";
import { createMockClient } from "@tests/helpers/mocks";

describe("warnIfOffline", () => {
	it("logs nothing at all while the bot is connected", () => {
		const logger = { info: jest.fn(), warn: jest.fn() };

		warnIfOffline(createMockClient({ logger, isReady: () => true } as never));

		expect(logger.info).not.toHaveBeenCalled();
		expect(logger.warn).not.toHaveBeenCalled();
	});

	it("warns when the process runs but Discord does not have it", () => {
		const logger = { info: jest.fn(), warn: jest.fn() };

		warnIfOffline(
			createMockClient({ logger, isReady: () => true, ws: { ping: 42, shards: new Collection() } } as never),
		);

		expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("not connected to Discord"));
	});
});
