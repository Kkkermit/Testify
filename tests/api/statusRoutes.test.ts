import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { forgetStatus, status, statusDetails } from "@api/routes/status";
import { type TestifyClient } from "@core/client";
import { statusReport } from "@lib/bot";
import { answerLikeTheApp } from "@tests/helpers/apiHarness";

jest.mock("@lib/bot", () => ({ statusReport: jest.fn() }));

type Report = Awaited<ReturnType<typeof statusReport>>;

const REPORT = { summary: { level: "operational" }, details: { services: [] } } as unknown as Report;

function appFor(signedIn: boolean): Hono<ApiBindings> {
	const app = new Hono<ApiBindings>();
	app.use("*", async (context, next) => {
		context.set("client", {} as TestifyClient);
		if (signedIn) context.set("session", { _id: "s", userId: "100000000000000002" } as never);
		await next();
	});
	app.route("/status", status);
	app.route("/status/details", statusDetails);
	answerLikeTheApp(app);

	return app;
}

beforeEach(() => {
	jest.clearAllMocks();
	forgetStatus();
	jest.mocked(statusReport).mockResolvedValue(REPORT);
});

describe("GET /status", () => {
	/** The status page is the website's, so somebody signed out, or on a host with no dashboard, can read it. */
	it("answers somebody signed out", async () => {
		const answer = await appFor(false).request("/status");

		expect(answer.status).toBe(200);
		expect(await answer.json()).toEqual(REPORT.summary);
	});

	it("keeps the details for somebody signed in, out of the same report", async () => {
		expect((await appFor(false).request("/status/details")).status).toBe(401);

		const app = appFor(true);
		await app.request("/status");
		expect(await (await app.request("/status/details")).json()).toEqual(REPORT.details);
		expect(statusReport).toHaveBeenCalledTimes(1);
	});

	/** Every open tab polls, and each report pings the database. */
	it("reuses a report for a few seconds rather than rebuilding it per request", async () => {
		const app = appFor(true);

		await app.request("/status");
		await app.request("/status");

		expect(statusReport).toHaveBeenCalledTimes(1);
	});

	/** The page is public, so anybody could send a burst while a report was being built and have each build its own. */
	it("builds one report for requests that arrive together, and keeps no failure", async () => {
		const app = appFor(false);
		let finish: (report: Report) => void = () => undefined;
		jest.mocked(statusReport).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));

		const burst = Array.from({ length: 10 }, () => Promise.resolve(app.request("/status")));
		finish(REPORT);
		const answers = await Promise.all(burst);

		expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(200));
		expect(statusReport).toHaveBeenCalledTimes(1);

		forgetStatus();
		jest.mocked(statusReport).mockRejectedValueOnce(new Error("database down"));
		expect((await app.request("/status")).status).toBe(500);
		expect((await app.request("/status")).status).toBe(200);
	});
});
