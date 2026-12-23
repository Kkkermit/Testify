import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { inTurn } from "@api/middleware/turns";

const pause = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** A screen as most are kept: the record is read, what was sent is laid over it, and the whole is saved. */
function screen(): { app: Hono<ApiBindings>; saved: () => Record<string, unknown> } {
	let record: Record<string, unknown> = {};
	const app = new Hono<ApiBindings>();

	app.use("*", inTurn);
	app.patch("/screen", async (context) => {
		const current = record;
		const patch = await context.req.json<Record<string, unknown>>();
		await pause();
		if (patch.refused === true) throw new Error("refused");
		record = { ...current, ...patch };
		return context.json(record);
	});

	return { app, saved: () => record };
}

const save = (app: Hono<ApiBindings>, patch: object): Response | Promise<Response> =>
	app.request("/screen", { method: "PATCH", body: JSON.stringify(patch) });

describe("writes to one address", () => {
	it("keeps both of two changes saved at the same moment", async () => {
		const { app, saved } = screen();

		await Promise.all([save(app, { message: "Hello" }), save(app, { style: "card" }), save(app, { enabled: true })]);

		expect(saved()).toEqual({ message: "Hello", style: "card", enabled: true });
	});

	it("goes on to the next after one that was refused", async () => {
		const { app, saved } = screen();
		app.onError((_, context) => context.text("refused", 500));

		const answers = await Promise.all([save(app, { refused: true }), save(app, { style: "card" })]);

		expect(answers.map((answer) => answer.status)).toEqual([500, 200]);
		expect(saved()).toEqual({ style: "card" });
	});
});
