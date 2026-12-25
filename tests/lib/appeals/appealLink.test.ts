import { appealFields } from "@lib/appeals/appealLink.util";

jest.mock("@database/repositories/appealRepository", () => ({
	getAppealSettings: jest.fn(() => Promise.resolve({ enabled: true, channelId: "800000000000000001" })),
}));

const fieldsAt = (address: string) =>
	appealFields({
		id: "900000000000000001",
		client: { env: { DASHBOARD_ENABLED: true, DASHBOARD_BASE_URL: address }, featuresOff: new Set() },
	} as never);

/** Somebody banned from a server whose bot runs at home was sent to their own computer to appeal. */
it("sends somebody to appeal only where they can open the page", async () => {
	expect(JSON.stringify(await fieldsAt("https://bot.example.com/"))).toContain("https://bot.example.com/appeals ");
	expect(await fieldsAt("http://localhost:3000")).toEqual([]);
});
