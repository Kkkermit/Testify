import { type Env } from "@config/env";
import { announcePages, INDEXNOW_ENDPOINT } from "@lib/site/indexNow.util";

const KEY = "3f1c9b2e-indexnow-key";
const ENV = { DASHBOARD_BASE_URL: "https://bot.example", INDEXNOW_KEY: KEY } as Env;
const PATHS = (): string[] => ["/", "/docs", "/docs/setup", "/terms"];

function logger(): { debug: jest.Mock; warn: jest.Mock } {
	return { debug: jest.fn(), warn: jest.fn() };
}

let sent: jest.SpyInstance<Promise<Response>, Parameters<typeof fetch>>;

beforeEach(() => {
	sent = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
});

describe("announcePages", () => {
	/** IndexNow checks the key against the file the site serves, and takes only addresses on the host it was named. */
	it("posts the site's pages, its host and where its key is, as JSON, to IndexNow", async () => {
		const log = logger();
		await announcePages({ ...ENV, DASHBOARD_BASE_URL: "https://bot.example/" }, PATHS, log);

		expect(sent).toHaveBeenCalledTimes(1);
		const [url, init] = sent.mock.calls[0] ?? [];
		expect(url).toBe(INDEXNOW_ENDPOINT);
		expect(init?.method).toBe("POST");
		expect(init?.headers).toEqual({ "Content-Type": "application/json; charset=utf-8" });
		expect(typeof init?.body).toBe("string");
		expect(JSON.parse(init?.body as string)).toEqual({
			host: "bot.example",
			key: KEY,
			keyLocation: `https://bot.example/${KEY}.txt`,
			urlList: [
				"https://bot.example/",
				"https://bot.example/docs",
				"https://bot.example/docs/setup",
				"https://bot.example/terms",
			],
		});
		expect(log.warn).not.toHaveBeenCalled();
	});

	/** A copy on localhost, or one whose owner never made a key, has nothing a search engine can be sent to. */
	it("sends nothing without a key, without an https address or without a page", async () => {
		const quiet = [
			{ ...ENV, INDEXNOW_KEY: undefined },
			{ ...ENV, DASHBOARD_BASE_URL: "http://bot.example" },
			{ ...ENV, DASHBOARD_BASE_URL: undefined },
		] as Env[];

		for (const env of quiet) await announcePages(env, PATHS, logger());
		await announcePages(ENV, () => [], logger());

		expect(sent).not.toHaveBeenCalled();
	});

	/** Being found later is no reason to stop a start, and the warning must not carry the key into a log collector. */
	it("logs a refusal or a dead network once, as a warning without the key, and never throws", async () => {
		sent.mockResolvedValueOnce(new Response("Forbidden", { status: 403 }));
		sent.mockRejectedValueOnce(new TypeError("fetch failed"));
		const log = logger();

		await expect(announcePages(ENV, PATHS, log)).resolves.toBeUndefined();
		await expect(announcePages(ENV, PATHS, log)).resolves.toBeUndefined();

		expect(log.warn).toHaveBeenCalledTimes(2);
		expect(log.warn).toHaveBeenCalledWith(
			{ err: expect.any(Error) as unknown },
			expect.stringMatching(/^\[WEBSITE\] /),
		);
		expect(
			JSON.stringify(log.warn.mock.calls, (_key, value: unknown) => (value instanceof Error ? value.message : value)),
		).not.toContain(KEY);
	});

	/** The guides are read from the help desk when the pages are announced, and a desk that fails must not end the bot. */
	it("warns rather than throws when the pages cannot be read", async () => {
		const log = logger();
		const unreadable = (): string[] => {
			throw new Error("The help desk is not loaded.");
		};

		await expect(announcePages(ENV, unreadable, log)).resolves.toBeUndefined();

		expect(sent).not.toHaveBeenCalled();
		expect(log.warn).toHaveBeenCalledTimes(1);
	});
});
