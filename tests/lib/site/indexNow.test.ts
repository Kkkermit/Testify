import { type Env } from "@config/env";
import { markAnnounced, recordSitePages } from "@database/repositories/sitePageRepository";
import { announcePages, INDEXNOW_ENDPOINT, type PublishedPages } from "@lib/site/indexNow.util";

jest.mock("@database/repositories/sitePageRepository", () => ({
	recordSitePages: jest.fn(),
	markAnnounced: jest.fn(() => Promise.resolve()),
}));

const KEY = "3f1c9b2e-indexnow-key";
const ENV = { DASHBOARD_BASE_URL: "https://bot.example", INDEXNOW_KEY: KEY } as Env;
const CHANGED = new Date("2027-01-01T00:00:00Z");

const published = (...paths: string[]): PublishedPages => ({
	hashes: () => new Map(paths.map((path) => [path, "hash"])),
	date: jest.fn(),
});
const PAGES = published("/", "/docs", "/docs/setup", "/terms");

function logger(): { debug: jest.Mock; warn: jest.Mock } {
	return { debug: jest.fn(), warn: jest.fn() };
}

let sent: jest.SpyInstance<Promise<Response>, Parameters<typeof fetch>>;

beforeEach(() => {
	sent = jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
	jest.mocked(markAnnounced).mockClear();
	jest
		.mocked(recordSitePages)
		.mockImplementation((hashes) =>
			Promise.resolve([...hashes.keys()].map((url) => ({ url, changedAt: CHANGED, announced: false }))),
		);
});

describe("announcePages", () => {
	/** IndexNow checks the key against the file the site serves, and takes only addresses on the host it was named. */
	it("posts the site's pages, its host and where its key is, as JSON, to IndexNow", async () => {
		const log = logger();
		await announcePages({ ...ENV, DASHBOARD_BASE_URL: "https://bot.example/" }, PAGES, log);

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

		for (const env of quiet) await announcePages(env, PAGES, logger());
		await announcePages(ENV, published(), logger());

		expect(sent).not.toHaveBeenCalled();
	});

	/** IndexNow asks for changed pages only, and a page it refused is still one it has not been told about. */
	it("dates every page, sends only the ones that changed, and marks them only once they are taken", async () => {
		const pages = published("/", "/docs");
		jest.mocked(recordSitePages).mockResolvedValue([
			{ url: "https://bot.example/", changedAt: CHANGED, announced: true },
			{ url: "https://bot.example/docs", changedAt: CHANGED, announced: false },
		]);
		sent.mockResolvedValueOnce(new Response("Busy", { status: 429 }));

		await announcePages(ENV, pages, logger());
		expect(markAnnounced).not.toHaveBeenCalled();
		await announcePages(ENV, pages, logger());

		expect(pages.date).toHaveBeenCalledWith(
			new Map([
				["https://bot.example/", CHANGED],
				["https://bot.example/docs", CHANGED],
			]),
		);
		expect(JSON.parse(sent.mock.calls[1]?.[1]?.body as string)).toMatchObject({
			urlList: ["https://bot.example/docs"],
		});
		expect(markAnnounced).toHaveBeenCalledWith(["https://bot.example/docs"]);
	});

	/** Being found later is no reason to stop a start, and the warning must not carry the key into a log collector. */
	it("logs a refusal or a dead network once, as a warning without the key, and never throws", async () => {
		sent.mockResolvedValueOnce(new Response("Forbidden", { status: 403 }));
		sent.mockRejectedValueOnce(new TypeError("fetch failed"));
		const log = logger();

		await expect(announcePages(ENV, PAGES, log)).resolves.toBeUndefined();
		await expect(announcePages(ENV, PAGES, log)).resolves.toBeUndefined();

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
		const unreadable: PublishedPages = {
			hashes: () => {
				throw new Error("The help desk is not loaded.");
			},
			date: jest.fn(),
		};

		await expect(announcePages(ENV, unreadable, log)).resolves.toBeUndefined();

		expect(sent).not.toHaveBeenCalled();
		expect(log.warn).toHaveBeenCalledTimes(1);
	});
});
