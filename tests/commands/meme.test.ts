import meme from "@commands/community/subcommands/meme.command";
import { UserFacingError } from "@core/errors";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

const post = (title: string, extra: object = {}) => ({
	data: { title, url: "https://i.redd.it/a.png", permalink: "/r/x/1", subreddit_name_prefixed: "r/x", ...extra },
});
const listing = (...children: object[]) => new Response(JSON.stringify({ data: { children } }));
const ask = (subreddit: string) => {
	const interaction = createMockInteraction({ options: { subreddit } });
	return { interaction, done: meme.run?.(interaction, createMockClient()) };
};

afterEach(() => jest.restoreAllMocks());

/** Its cooldown is per person, so a busy server could otherwise ask Reddit for the same list every second. */
it("asks Reddit once for a subreddit several people want a meme from", async () => {
	const fetched = jest.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(listing(post("one"))));

	await ask("memes").done;
	await ask("memes").done;

	expect(fetched).toHaveBeenCalledTimes(1);
});

it("keeps an age-restricted post out of an ordinary channel, and says so when nothing else is left", async () => {
	jest.spyOn(globalThis, "fetch").mockResolvedValue(listing(post("adult", { over_18: true })));

	await expect(ask("dankmemes").done).rejects.toBeInstanceOf(UserFacingError);
});
