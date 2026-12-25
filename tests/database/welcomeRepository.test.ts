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

	it("says there is a picture without sending it to a reader that only wants the settings", async () => {
		const background = { data: Buffer.from("a picture"), contentType: "image/png", name: "beach.png" };
		await saveWelcome(GUILD, { channelId: CHANNEL, message: "Hello {user}", background });

		const read = await getWelcome(GUILD, { picture: false });
		expect(read?.background).toEqual({ contentType: "image/png", name: "beach.png" });
		expect((await getWelcome(GUILD))?.background?.data).toEqual(background.data);
	});
});
