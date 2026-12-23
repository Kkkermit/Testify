import { disableWelcome, getWelcome, saveWelcome } from "@database/repositories/welcomeRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const CHANNEL = "400000000000000001";

describeWithMongo("welcomeRepository", () => {
	it("greets nobody while off, and still has the words when it is turned on again", async () => {
		await saveWelcome(GUILD, { channelId: CHANNEL, message: "Hello {user}" });

		await disableWelcome(GUILD);
		expect(await getWelcome(GUILD)).toBeNull();
		expect(await getWelcome(GUILD, { evenIfOff: true })).toMatchObject({ channelId: CHANNEL, message: "Hello {user}" });

		await saveWelcome(GUILD, { channelId: CHANNEL });
		expect(await getWelcome(GUILD)).toMatchObject({ message: "Hello {user}" });
	});
});
