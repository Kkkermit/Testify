import { HoneypotConfig } from "@database/models/honeypot.schema";
import {
	countHoneypotCatch,
	getHoneypot,
	purgeHoneypot,
	saveHoneypot,
	setHoneypotWarning,
} from "@database/repositories/honeypotRepository";
import { DEFAULT_HONEYPOT } from "@testify/shared";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const TRAP = "400000000000000001";
const ADMIN = "100000000000000001";

describeWithMongo("honeypotRepository", () => {
	/** Asked on every message, so a stale answer would go on removing people from a channel that is no longer a trap. */
	it("starts from the defaults and is read afresh after every write", async () => {
		expect(await getHoneypot(GUILD)).toBeNull();

		await saveHoneypot(GUILD, { channelId: TRAP }, ADMIN);
		expect(await getHoneypot(GUILD)).toMatchObject({ ...DEFAULT_HONEYPOT, channelId: TRAP, caught: 0 });

		await setHoneypotWarning(GUILD, { warningChannelId: TRAP, warningMessageId: "1" });
		expect(await getHoneypot(GUILD)).toMatchObject({ warningChannelId: TRAP, warningMessageId: "1" });

		await Promise.all([countHoneypotCatch(GUILD), countHoneypotCatch(GUILD)]);
		expect(await getHoneypot(GUILD)).toMatchObject({ caught: 2, lastCaughtAt: expect.any(Date) });
	});

	it("forgets a server's trap, and its cached copy, when the bot leaves", async () => {
		await saveHoneypot(GUILD, { channelId: TRAP }, ADMIN);
		await saveHoneypot(OTHER, { channelId: TRAP }, ADMIN);
		await getHoneypot(GUILD);

		await purgeHoneypot(GUILD);

		expect(await getHoneypot(GUILD)).toBeNull();
		expect(await HoneypotConfig.countDocuments({ guildId: OTHER })).toBe(1);
	});
});
