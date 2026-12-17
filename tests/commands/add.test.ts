import { createCanvas } from "@napi-rs/canvas";
import add from "@commands/moderation/add.command";
import { UserFacingError } from "@core/errors";
import { getPublicHttps } from "@lib/infra/publicFetch.util";
import type * as PublicFetch from "@lib/infra/publicFetch.util";
import { createMockClient, createMockGuild, createMockInteraction } from "@tests/helpers/mocks";

// The real guard, so an address off the public internet is refused as it would be; a test can stand in for the network.
jest.mock("@lib/infra/publicFetch.util", () => {
	const actual = jest.requireActual<typeof PublicFetch>("@lib/infra/publicFetch.util");
	return { ...actual, getPublicHttps: jest.fn(actual.getPublicHttps) };
});

/** `/add` downloads what it is pointed at, and a body handed to discord.js by address is read whole into memory. */

const MEGABYTE = 1024 * 1024;

function subcommand(name: string) {
	const found = add.subcommands?.find((sub) => sub.name === name);
	if (found === undefined) throw new Error(`no ${name} subcommand`);
	return found;
}

function inServer(options: Record<string, unknown>) {
	const created = {
		name: "made",
		imageURL: () => "https://cdn.discordapp.com/emojis/1.png",
		toString: () => "<:made:1>",
	};
	const emojis = { create: jest.fn(() => Promise.resolve(created)) };
	const stickers = { create: jest.fn(() => Promise.resolve(created)) };
	const guild = createMockGuild({ emojis, stickers } as never);
	const interaction = createMockInteraction({ options: options as never, overrides: { guild } });
	return { interaction, emojis, stickers };
}

/** A body that never ends, as a hostile address can send. */
function endless(): Response {
	return new Response(
		new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.enqueue(new Uint8Array(MEGABYTE));
			},
		}),
		{ status: 200, headers: { "content-type": "image/png" } },
	);
}

afterEach(() => {
	jest.restoreAllMocks();
});

describe("/add emoji", () => {
	it("refuses an address whose body runs past what a picture may be, without handing it to Discord", async () => {
		jest.mocked(getPublicHttps).mockResolvedValueOnce(endless());
		const { interaction, emojis } = inServer({ emoji: "https://example.invalid/huge.png", name: "huge" });

		await expect(subcommand("emoji").run(interaction, createMockClient())).rejects.toBeInstanceOf(UserFacingError);
		expect(emojis.create).not.toHaveBeenCalled();
	});

	it("uploads the picture's own bytes, never the address for discord.js to fetch", async () => {
		const png = createCanvas(32, 32).toBuffer("image/png");
		jest.mocked(getPublicHttps).mockResolvedValueOnce(new Response(png, { status: 200 }));
		const { interaction, emojis } = inServer({ emoji: "https://example.invalid/small.png", name: "small" });

		await subcommand("emoji").run(interaction, createMockClient());

		const [[upload]] = emojis.create.mock.calls as unknown as [[{ attachment: unknown }]];
		expect(Buffer.isBuffer(upload.attachment)).toBe(true);
	});

	/** Anybody can be the admin of a server of their own, so the address is somebody else's choice of where the bot goes. */
	it("never reaches into the host's own network, such as the cloud metadata service", async () => {
		const { interaction, emojis } = inServer({ emoji: "https://169.254.169.254/latest/meta-data/", name: "meta" });

		await expect(subcommand("emoji").run(interaction, createMockClient())).rejects.toBeInstanceOf(UserFacingError);
		expect(emojis.create).not.toHaveBeenCalled();
	});
});

describe("/add sticker", () => {
	it("refuses a file larger than Discord takes for a sticker before downloading it", async () => {
		const fetched = jest.spyOn(globalThis, "fetch");
		const file = { url: "https://cdn.discordapp.com/attachments/1/2/big.png", name: "big.png", size: 500 * MEGABYTE };
		const { interaction, stickers } = inServer({ sticker: file, name: "big" });

		await expect(subcommand("sticker").run(interaction, createMockClient())).rejects.toBeInstanceOf(UserFacingError);
		expect(stickers.create).not.toHaveBeenCalled();
		expect(fetched).not.toHaveBeenCalled();
	});
});
