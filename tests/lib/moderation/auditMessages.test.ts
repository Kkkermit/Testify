import { Collection } from "discord.js";
import { messageDeleted, messageEdited, messagesCleared } from "@lib/moderation/auditMessages.util";
import { auditPost } from "@lib/moderation/auditPost.util";
import { textOf } from "@tests/helpers/containers";
import { createMockMessage, createMockUser } from "@tests/helpers/mocks";

const GUILD = "900000000000000001";
const SENT = "1585675160541724934";

const files = (...names: string[]) => new Collection(names.map((name) => [name, { id: name, name }]));

function message(more: Record<string, unknown> = {}): never {
	const base = {
		id: SENT,
		partial: false,
		poll: null,
		stickers: new Collection(),
		reference: null,
		editedTimestamp: null,
	};
	return createMockMessage({ content: "hello", overrides: { ...base, ...more } as never }) as never;
}

const unseen = (more: Record<string, unknown> = {}): never =>
	message({ content: null, author: null, partial: true, ...more });

const drawn = (entry: ReturnType<typeof messageEdited>): string =>
	entry === null ? "" : textOf(auditPost(entry, { at: 0, act: null, screenUrl: null }));

describe("a deleted message", () => {
	it("says who wrote it, where, its files and what it answered", () => {
		const text = drawn(
			messageDeleted(
				message({
					attachments: files("cat_picture.png"),
					stickers: files("wave"),
					reference: { messageId: "1585675160541724000", channelId: "500000000000000005", type: 0 },
					mentions: { repliedUser: createMockUser({ id: "300000000000000003", username: "bob" }) },
				}),
				GUILD,
			),
		);

		expect(text).toContain("Written by:** <@200000000000000002> (alice)");
		expect(text).toContain("cat\\_picture.png");
		expect(text).toContain("wave");
		expect(text).toContain("by <@300000000000000003> (bob)");
		expect(text).toContain("> hello");
	});

	it("quotes what a forward passed on, and says so when the bot never saw it", () => {
		const forwarded = message({
			content: "",
			messageSnapshots: new Collection([["1", { content: "passed on", attachments: files(), stickers: files() }]]),
		});

		expect(drawn(messageDeleted(forwarded, GUILD))).toContain("What it forwarded**\n> passed on");
		expect(drawn(messageDeleted(unseen(), GUILD))).toContain("Unknown, as I had not seen it");
	});
});

describe("an edited message", () => {
	it("shows both texts, one of them empty or neither seen included", () => {
		expect(drawn(messageEdited(message({ content: "" }), message({ content: "now with words" }), GUILD))).toMatch(
			/Before\*\*\n> \*No text\*[^]*After\*\*\n> now with words/,
		);

		const now = Date.now();
		const after = message({ content: "after", editedTimestamp: now });
		expect(drawn(messageEdited(unseen(), after, GUILD, now))).toContain("Before:** Unknown");
	});

	/** Discord sends the same event when a link's preview loads or a message is pinned, months later included. */
	it("is not an edit when nothing somebody wrote changed", () => {
		const now = Date.now();
		const old = message({ editedTimestamp: now - 86_400_000 });

		expect(messageEdited(message(), message(), GUILD, now)).toBeNull();
		expect(messageEdited(unseen(), message(), GUILD, now)).toBeNull();
		expect(messageEdited(unseen(), old, GUILD, now)).toBeNull();
	});
});

it("says how many messages were cleared and by whom they were written, most first", () => {
	const by = (id: string): never => message({ author: createMockUser({ id }) });
	const cleared = new Collection([
		["1585675160541724001", by("1")],
		["1585675160541724002", by("2")],
		["1585675160541724003", by("2")],
		["1585675160541724004", unseen()],
	]);

	const text = drawn(messagesCleared(cleared, { id: "5", guild: { id: GUILD } } as never));

	expect(text).toContain("How many:** 4");
	expect(text).toContain("<@2> (2), <@1> (1), 1 I had not seen");
});
