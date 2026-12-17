import { DiscordAPIError, type Guild, RESTJSONErrorCodes, type User } from "discord.js";
import { getBirthdaySettings, saveBirthdaySettings, shareBirthday } from "@database/repositories/birthdayRepository";
import { applyBirthdaySettings, birthdayPost, postBirthday, setOwnBirthday } from "@lib/birthdays/birthdayActions.util";
import { canPostIn } from "@lib/discord/channels.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/birthdayRepository", () => ({
	countBirthdays: jest.fn(() => Promise.resolve(0)),
	forgetBirthday: jest.fn(),
	getBirthdaySettings: jest.fn(() => Promise.resolve(null)),
	listBirthdays: jest.fn(() => Promise.resolve([])),
	saveBirthdaySettings: jest.fn(() => Promise.resolve({})),
	shareBirthday: jest.fn((guildId: string, userId: string, username: string, day: number, month: number) =>
		Promise.resolve({ guildId, userId, username, day, month }),
	),
}));
jest.mock("@lib/discord/channels.util", () => ({ canPostIn: jest.fn(() => true) }));

const GUILD = "900000000000000001";
const CHANNEL = "400000000000000001";
const guild = { id: GUILD, name: "Test Server", memberCount: 40, members: { cache: new Map() } } as unknown as Guild;

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(canPostIn).mockReturnValue(true);
	jest.mocked(getBirthdaySettings).mockResolvedValue(null);
});

describe("applyBirthdaySettings", () => {
	it("refuses to turn on with nowhere to post, and a channel it cannot post in", async () => {
		await expect(applyBirthdaySettings(guild, { enabled: true }, null)).rejects.toThrow(/Pick a channel/);

		jest.mocked(canPostIn).mockReturnValue(false);
		await expect(applyBirthdaySettings(guild, { channelId: CHANNEL }, null)).rejects.toThrow(/cannot post/);
		expect(saveBirthdaySettings).not.toHaveBeenCalled();
	});
});

describe("setOwnBirthday", () => {
	const sam = { id: "100000000000000001", username: "sam" } as User;

	it("refuses a day the month does not have", async () => {
		await expect(setOwnBirthday(GUILD, sam, 31, 4)).rejects.toThrow(/not a day in that month/);
		expect(shareBirthday).not.toHaveBeenCalled();
	});
});

describe("birthdayPost", () => {
	/** The text is whatever a manager typed, so the member it is for is the only one it may ping. */
	it("fills the message and pings only the member", () => {
		const post = birthdayPost({ id: "1", username: "sam" }, guild, {
			message: "@everyone, it is {username}'s day! {user}",
		});

		expect(post).toEqual({
			content: "@everyone, it is sam's day! <@1>",
			allowedMentions: { users: ["1"] },
		});
	});
});

it("keeps a birthday post to what one message holds, however long the server's name", () => {
	const post = birthdayPost(
		{ id: "1", username: "sam" },
		{ name: "n".repeat(100), memberCount: 3 },
		{
			message: "{server}".repeat(62),
		},
	);

	expect(post.content?.length).toBeLessThanOrEqual(2_000);
});

describe("postBirthday", () => {
	const settings = { enabled: true, channelId: CHANNEL, message: "Happy birthday, {user}!" };
	const stored = { guildId: GUILD, userId: "1", username: "sam", day: 25, month: 10 };

	const unknownMember = new DiscordAPIError(
		{ message: "Unknown Member", code: RESTJSONErrorCodes.UnknownMember },
		RESTJSONErrorCodes.UnknownMember,
		404,
		"GET",
		"u",
		{},
	);

	function clientWith(member: unknown, channel: unknown, refusal: Error = unknownMember) {
		return createMockClient({
			guilds: {
				cache: new Map([
					[
						GUILD,
						{
							...guild,
							members: {
								fetch: jest.fn(() => (member === null ? Promise.reject(refusal) : Promise.resolve(member))),
							},
							channels: { fetch: jest.fn(() => Promise.resolve(channel)) },
						},
					],
				]),
			},
		} as never);
	}

	it("says when the member has gone, or the channel will not take it", async () => {
		expect(await postBirthday(clientWith(null, null), stored, settings)).toBe("gone");
		expect(
			await postBirthday(
				clientWith({ id: "1", user: { username: "sam" } }, { isSendable: () => false }),
				stored,
				settings,
			),
		).toBe("unreachable");
		expect(await postBirthday(clientWith(null, null), { ...stored, guildId: "9" }, settings)).toBe("unreachable");
	});

	/** Any failure to fetch the member read as gone, so a moment of Discord trouble deleted the birthday they shared. */
	it("throws a failure that may pass rather than calling the member gone", async () => {
		await expect(
			postBirthday(clientWith(null, null, new Error("Service Unavailable")), stored, settings),
		).rejects.toThrow("Service Unavailable");
	});
});
