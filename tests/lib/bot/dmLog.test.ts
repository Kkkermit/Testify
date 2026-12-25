import { DiscordAPIError, MessageFlags, RESTJSONErrorCodes } from "discord.js";
import dmLog from "@buttons/dmLog";
import { parseCustomId } from "@core/button";
import { attachmentName, DM_LOG_ID, dmLogMessage, dmLogRow, replyToDirectMessage } from "@lib/bot/dmLog.util";
import { type LoggedUser } from "@lib/bot/logFields.util";
import { createMockClient, createMockUser } from "@tests/helpers/mocks";

jest.mock("@database/repositories/profileRepository", () => ({ findDirectMessage: jest.fn() }));

const OWNER = "100000000000000001";
const AUTHOR = "222222222222222222";
const LOG_MESSAGE = "555555555555555555";

const author: LoggedUser = {
	id: AUTHOR,
	username: "kermit",
	displayName: "Kermit",
	avatarUrl: "https://cdn.example/avatar.png",
	createdAt: 1_500_000_000_000,
	bot: false,
};

function labelsOf(rows: ReturnType<typeof dmLogRow>): { label: string | undefined; id: string }[] {
	return rows.flatMap((each) =>
		each.toJSON().components.map((part) => {
			const json = part as { label?: string; custom_id: string };
			return { label: json.label, id: json.custom_id };
		}),
	);
}

describe("the DM log post", () => {
	it("lists as many whole links as the field holds, and counts the rest", () => {
		const attachmentUrls = Array.from(
			{ length: 10 },
			(_, index) => `https://cdn.example/a/file${String(index)}.txt?hm=${"f".repeat(200)}`,
		);
		const posted = dmLogMessage(author, { content: "hi", sentAt: new Date(), attachmentUrls });
		const field = (posted.embeds![0] as { toJSON(): { fields: { name: string; value: string }[] } }).toJSON()
			.fields[2]!;

		expect(field.name).toBe("Attachments (10)");
		expect(field.value.split("\n").every((line) => /^\[file\d\.txt\]\(https:\S+f\)$/.test(line))).toBe(true);
	});

	it("lists attachments by their own names and shows the first picture", () => {
		const posted = dmLogMessage(author, {
			content: "",
			sentAt: new Date(),
			attachmentUrls: ["https://cdn.example/a/notes.txt?ex=1", "https://cdn.example/a/cat%20photo.png?ex=2"],
		});
		const json = (
			posted.embeds![0] as {
				toJSON(): { description: string; image?: { url: string }; fields: { name: string; value: string }[] };
			}
		).toJSON();

		expect(json.description).toBe("*No text content.*");
		expect(json.fields[2]).toMatchObject({ name: "Attachments (2)" });
		expect(json.fields[2]!.value).toContain("[notes.txt]");
		expect(json.fields[2]!.value).toContain("[cat photo.png]");
		expect(json.image?.url).toBe("https://cdn.example/a/cat%20photo.png?ex=2");
		expect(attachmentName("https://cdn.example/")).toBe("attachment");
		// `decodeURIComponent` throws on this, which lost the whole post.
		expect(attachmentName("https://cdn.example/100%.txt")).toBe("100%.txt");
	});

	/** User info replaced the whole post, and there was no way back to the message or to Reply. */
	it("offers Back and Reply on the sender's details", () => {
		const buttons = labelsOf(dmLogRow(AUTHOR, "user"));

		expect(buttons.map((button) => button.label)).toEqual(["Back to message", "Reply"]);
		expect(buttons.map((button) => parseCustomId(button.id))).toEqual([
			{ id: DM_LOG_ID, action: "back", args: [AUTHOR] },
			{ id: DM_LOG_ID, action: "reply", args: [AUTHOR] },
		]);
	});
});

describe("the DM log's buttons", () => {
	const user = createMockUser({ id: AUTHOR, username: "kermit", send: jest.fn(() => Promise.resolve()) } as never);
	const client = createMockClient({
		isOwner: (id: string) => id === OWNER,
		users: { fetch: jest.fn(() => Promise.resolve(user)) },
	} as never);

	function pressed(presser = OWNER, modal?: string) {
		return {
			user: { id: presser },
			message: { id: LOG_MESSAGE },
			isButton: () => modal === undefined,
			isModalSubmit: () => modal !== undefined,
			fields: { getTextInputValue: () => modal ?? "" },
			update: jest.fn(() => Promise.resolve()),
			reply: jest.fn(() => Promise.resolve()),
			showModal: jest.fn(() => Promise.resolve()),
		};
	}
	const run = (interaction: ReturnType<typeof pressed>, action: string) =>
		dmLog.run(interaction as never, { client, action, args: [AUTHOR] });

	beforeEach(() => jest.clearAllMocks());

	/** The router's last-argument check refused everybody but the sender, so the owner could not press User info at all. */
	it("is not limited to whoever sent the message", () => {
		expect(dmLog.ownerOnly).not.toBe(true);
	});

	it("opens a form, then sends the reply to the sender and confirms it privately", async () => {
		const opened = pressed();
		await run(opened, "reply");
		expect(opened.showModal).toHaveBeenCalled();

		const submitted = pressed(OWNER, "Thanks for the message!");
		await run(submitted, "send");

		expect(user.send).toHaveBeenCalledWith({ content: "Thanks for the message!", allowedMentions: { parse: [] } });
		expect(submitted.reply).toHaveBeenCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("Sent to **@kermit**"),
				flags: MessageFlags.Ephemeral,
			}),
		);
	});

	/** A full-length reply was echoed whole after "Sent to", so the confirmation passed 2,000 and failed once it had sent. */
	it("confirms a reply of the longest length the form allows within Discord's limit", async () => {
		const submitted = pressed(OWNER, "a".repeat(2_000));
		await run(submitted, "send");

		const [confirmation] = submitted.reply.mock.calls[0] as unknown as [{ content: string }];
		expect(confirmation.content.length).toBeLessThanOrEqual(2_000);
	});
});

describe("replying to a direct message", () => {
	const refusal = (code: number) => new DiscordAPIError({ message: "refused", code }, code, 404, "GET", "u", {});

	function clientWith(fetch: () => Promise<unknown>) {
		return createMockClient({ users: { fetch } } as never);
	}

	it("sends the reply as the bot, pinging nobody", async () => {
		const send = jest.fn(() => Promise.resolve());

		expect(
			await replyToDirectMessage(
				clientWith(() => Promise.resolve({ send })),
				AUTHOR,
				"@everyone hi",
			),
		).toBe(true);
		expect(send).toHaveBeenCalledWith({ content: "@everyone hi", allowedMentions: { parse: [] } });
	});

	it("says nothing was sent when they do not accept direct messages from the bot", async () => {
		const send = jest.fn(() => Promise.reject(refusal(RESTJSONErrorCodes.CannotSendMessagesToThisUser)));

		expect(
			await replyToDirectMessage(
				clientWith(() => Promise.resolve({ send })),
				AUTHOR,
				"hi",
			),
		).toBe(false);
	});

	/** A direct message is kept ninety days, and an account deleted in that time made the console's reply a 500. */
	it("says nothing was sent when Discord no longer has the account", async () => {
		const gone = clientWith(() => Promise.reject(refusal(RESTJSONErrorCodes.UnknownUser)));

		expect(await replyToDirectMessage(gone, AUTHOR, "hi")).toBe(false);
	});

	it("still fails loudly for anything else", async () => {
		const down = clientWith(() => Promise.reject(new Error("socket hang up")));

		await expect(replyToDirectMessage(down, AUTHOR, "hi")).rejects.toThrow("socket hang up");
	});
});
