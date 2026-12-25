import { apiAnswers, readDashboardEnv } from "../../scripts/waitForApi";

describe("readDashboardEnv", () => {
	/** The website is on by default and starts the API by itself, so only both switched off leaves nothing to wait for. */
	it("waits while the website or the dashboard is on", () => {
		expect(readDashboardEnv({}).enabled).toBe(true);
		expect(readDashboardEnv({ SITE_ENABLED: "false" }).enabled).toBe(false);
		expect(readDashboardEnv({ SITE_ENABLED: "false", DASHBOARD_ENABLED: "1" }).enabled).toBe(false);
		expect(readDashboardEnv({ SITE_ENABLED: "false", DASHBOARD_ENABLED: "true" }).enabled).toBe(true);
	});

	it("reads the port the bot will actually listen on", () => {
		expect(readDashboardEnv({ DASHBOARD_PORT: "4100" }).port).toBe(4_100);
	});

	/** Falls back to the same port `env.ts` defaults to. */
	it("falls back to 3000 when the port is absent or unusable", () => {
		expect(readDashboardEnv({}).port).toBe(3_000);
		expect(readDashboardEnv({ DASHBOARD_PORT: "" }).port).toBe(3_000);
		expect(readDashboardEnv({ DASHBOARD_PORT: "not a port" }).port).toBe(3_000);
		expect(readDashboardEnv({ DASHBOARD_PORT: "0" }).port).toBe(3_000);
		expect(readDashboardEnv({ DASHBOARD_PORT: "70000" }).port).toBe(3_000);
	});
});

describe("apiAnswers", () => {
	/** Dotenv keeps what is already set, so a developer's own file cannot switch the website off here. */
	beforeEach(() => {
		process.env.SITE_ENABLED = "true";
		jest.spyOn(process.stdout, "write").mockReturnValue(true);
	});

	/** The page used to start anyway, against nothing, under a box saying the API never came up. */
	it("says so when nothing answers in time, so the page is not started", async () => {
		const printed = jest.spyOn(process.stderr, "write").mockReturnValue(true);

		await expect(apiAnswers(0)).resolves.toBe(false);
		expect(printed.mock.calls.join("")).toContain("The bot's API never came up");
	});

	it("carries on once the API answers", async () => {
		jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));

		await expect(apiAnswers()).resolves.toBe(true);
	});
});
