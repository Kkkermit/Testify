import { DiscordAPIError, type Guild, RESTJSONErrorCodes } from "discord.js";
import { ABSENT_MS, AbsentMembers, absentMembers, GuildListCache, memberOrNull, STALE_MS } from "@api/guildCache";

const guilds = [{ id: "900000000000000001", name: "A server", icon: null, permissions: "32" }];

describe("GuildListCache", () => {
	/** An old list is better than an error page, but not one old enough to show a server somebody has left. */
	it("stands in with an older list only up to the stale limit", () => {
		const cache = new GuildListCache();
		cache.set("u", guilds, 0);

		expect(cache.stale("u", STALE_MS - 1)).toBe(guilds);
		expect(cache.stale("u", STALE_MS)).toBeNull();
	});
});

describe("somebody Discord says is not in a server", () => {
	const GUILD = "900000000000000001";
	const STRANGER = "100000000000000004";
	const unknownMember = () =>
		new DiscordAPIError(
			{ message: "Unknown Member", code: RESTJSONErrorCodes.UnknownMember },
			RESTJSONErrorCodes.UnknownMember,
			404,
			"GET",
			"u",
			{},
		);

	function guildWhere(fetch: jest.Mock): Guild {
		return { id: GUILD, members: { fetch } } as unknown as Guild;
	}

	beforeEach(() => {
		absentMembers.clear();
	});

	it("is taken at Discord's word for a while, then asked about again", () => {
		const absent = new AbsentMembers();
		absent.add(GUILD, STRANGER, 0);

		expect(absent.has(GUILD, STRANGER, ABSENT_MS - 1)).toBe(true);
		expect(absent.has("900000000000000002", STRANGER, 1)).toBe(false);
		expect(absent.has(GUILD, STRANGER, ABSENT_MS)).toBe(false);
	});

	/** A stranger reloading a server's page cost a request to Discord each time, queued in front of the bot's own. */
	it("costs one request to Discord however often they ask", async () => {
		const fetch = jest.fn(() => Promise.reject(unknownMember()));
		const guild = guildWhere(fetch);

		const answers = [await memberOrNull(guild, STRANGER), await memberOrNull(guild, STRANGER)];

		expect(answers).toEqual([null, null]);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	/** An outage is not an answer about the member, so a manager is not locked out for it. */
	it("is asked about again after anything but Discord saying they are not there", async () => {
		const member = { id: STRANGER };
		const fetch = jest
			.fn()
			.mockRejectedValueOnce(new Error("socket hang up"))
			.mockResolvedValueOnce(member);
		const guild = guildWhere(fetch);

		expect(await memberOrNull(guild, STRANGER)).toBeNull();
		expect(await memberOrNull(guild, STRANGER)).toBe(member);
	});
});
