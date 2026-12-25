import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { UserFacingError } from "@core/errors";
import { createSoftban, deactivateSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { recordCase } from "@lib/moderation/caseActions.util";
import {
	banUser,
	kickMember,
	removeTimeout,
	revokeSoftban,
	softbanUser,
	timeoutAndSay,
	timeoutMember,
	unbanUser,
} from "@lib/moderation/sanctions.util";

jest.mock("@database/repositories/moderationRepository", () => ({
	createSoftban: jest.fn(() => Promise.resolve()),
	deactivateSoftban: jest.fn(() => Promise.resolve(true)),
	getActiveSoftban: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/moderation/caseActions.util", () => ({ recordCase: jest.fn(() => Promise.resolve(null)) }));

const MOD = { id: "100000000000000001", name: "mod" };

const refusal = (code: number): DiscordAPIError =>
	new DiscordAPIError({ code, message: "No" }, code, 403, "PUT", "", {});

function world(options: { reachable?: boolean; alreadyBanned?: boolean } = {}) {
	const reachable = options.reachable !== false;
	const note = { delete: jest.fn(() => Promise.resolve()) };
	const user = { id: "100000000000000002", username: "someone", send: jest.fn(() => Promise.resolve(note)) };
	/** What Discord holds, which is what a lookup answers. */
	let banned = options.alreadyBanned === true;
	const member = {
		user,
		kickable: reachable,
		bannable: reachable,
		moderatable: reachable,
		communicationDisabledUntilTimestamp: null as number | null,
		kick: jest.fn(() => Promise.resolve()),
		timeout: jest.fn(() => Promise.resolve()),
	};
	const guild = {
		id: "400000000000000004",
		name: "Test Server",
		bans: {
			fetch: jest.fn(() =>
				banned ? Promise.resolve({ user }) : Promise.reject(refusal(RESTJSONErrorCodes.UnknownBan)),
			),
			remove: jest.fn(() => {
				banned = false;
				return Promise.resolve();
			}),
		},
		members: {
			ban: jest.fn(() => {
				banned = true;
				return Promise.resolve();
			}),
		},
	};
	const banWithNoAnswer = (): void => {
		guild.members.ban.mockImplementationOnce(() => {
			banned = true;
			return Promise.reject(new Error("This operation was aborted"));
		});
	};

	return { user, member, guild, note, banWithNoAnswer };
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("two actions on the same person at once", () => {
	it("finishes one before the next looks at whether they are banned", async () => {
		const { user, member, guild } = world();
		let release = (): void => undefined;
		guild.members.ban.mockReturnValueOnce(
			new Promise((resolve) => {
				release = () => {
					resolve();
				};
			}),
		);

		const first = softbanUser(guild as never, user as never, member as never, MOD, 60_000, "spam");
		const second = banUser(guild as never, user as never, null, MOD, "spam");
		while (guild.members.ban.mock.calls.length === 0) await new Promise((resolve) => setImmediate(resolve));
		await new Promise((resolve) => setImmediate(resolve));
		expect(guild.bans.fetch).toHaveBeenCalledTimes(1);

		release();
		await Promise.all([first, second]);
		expect(guild.members.ban).toHaveBeenCalledTimes(2);
	});
});

describe("kickMember", () => {
	it("says they have gone when somebody else got there first", async () => {
		const { member, guild } = world();
		member.kick.mockRejectedValueOnce(refusal(RESTJSONErrorCodes.UnknownMember));

		await expect(kickMember(guild as never, member as never, MOD, "spam")).rejects.toBeInstanceOf(UserFacingError);
		expect(recordCase).not.toHaveBeenCalled();
	});

	it("refuses a member the bot cannot reach", async () => {
		const { member, guild } = world({ reachable: false });

		await expect(kickMember(guild as never, member as never, MOD, "spam")).rejects.toBeInstanceOf(UserFacingError);
		expect(member.kick).not.toHaveBeenCalled();
		expect(recordCase).not.toHaveBeenCalled();
	});
});

describe("the audit log reason", () => {
	/** Discord refuses a kick, ban or timeout whose audit log reason passes 512 characters. */
	it("fits the moderator and a long reason within Discord's 512 characters", async () => {
		const { member, guild } = world();

		await kickMember(guild as never, member as never, MOD, "x".repeat(600));

		const sent = (member.kick.mock.calls as unknown as [string][])[0]![0];
		expect(sent).toHaveLength(512);
		expect(sent.startsWith("mod: x")).toBe(true);
	});
});

describe("banUser", () => {
	/** Somebody who left cannot be messaged, and trying would only fail. */
	it("bans somebody who has left without trying to message them", async () => {
		const { user, guild } = world();

		await expect(banUser(guild as never, user as never, null, MOD, "spam")).resolves.toMatchObject({
			notified: false,
		});
		expect(user.send).not.toHaveBeenCalled();
	});

	it("refuses a member the bot cannot reach", async () => {
		const { user, member, guild } = world({ reachable: false });

		await expect(banUser(guild as never, user as never, member as never, MOD, "spam")).rejects.toBeInstanceOf(
			UserFacingError,
		);
	});
});

describe("softbans beside bans", () => {
	it("refuses to put an end on a permanent ban", async () => {
		const { user, guild } = world({ alreadyBanned: true });

		await expect(softbanUser(guild as never, user as never, null, MOD, 1_000, "spam")).rejects.toThrow(/for good/);
		expect(createSoftban).not.toHaveBeenCalled();
	});

	it("ends the softban when the ban is lifted or made permanent", async () => {
		const { user, guild } = world({ alreadyBanned: true });
		jest.mocked(getActiveSoftban).mockResolvedValueOnce({} as never);

		await banUser(guild as never, user as never, null, MOD, "for good");
		await unbanUser(guild as never, user.id, MOD, "sorry");

		expect(jest.mocked(deactivateSoftban).mock.calls).toEqual([
			[guild.id, user.id],
			[guild.id, user.id],
		]);
	});

	it("bans nobody when the softban cannot be recorded", async () => {
		const { user, guild } = world();
		jest.mocked(createSoftban).mockRejectedValueOnce(new Error("down"));

		await expect(softbanUser(guild as never, user as never, null, MOD, 1e15, "spam")).rejects.toThrow(/five years/);
		await expect(softbanUser(guild as never, user as never, null, MOD, 1_000, "spam")).rejects.toThrow("down");
		expect(guild.members.ban).not.toHaveBeenCalled();
	});
});

describe("a ban Discord never answered for", () => {
	/** The ban had landed, so a softban whose record was dropped here had nothing left to end it. */
	it("counts as given once Discord says it stands, and a softban keeps its end", async () => {
		const { user, member, guild, note, banWithNoAnswer } = world();
		banWithNoAnswer();

		await softbanUser(guild as never, user as never, member as never, MOD, 60_000, "spam");

		expect(deactivateSoftban).not.toHaveBeenCalled();
		expect(note.delete).not.toHaveBeenCalled();
		expect(recordCase).toHaveBeenCalledTimes(1);
	});

	it("leaves the softban's end in place while nobody can say whether it stands", async () => {
		const { user, guild, banWithNoAnswer } = world();
		banWithNoAnswer();
		guild.bans.fetch
			.mockRejectedValueOnce(refusal(RESTJSONErrorCodes.UnknownBan))
			.mockRejectedValueOnce(new Error("aborted"));

		await expect(softbanUser(guild as never, user as never, null, MOD, 60_000, "spam")).rejects.toThrow(/still ends/);
		expect(deactivateSoftban).not.toHaveBeenCalled();
	});

	it("is not a softban when Discord refused it, and the member is not left with a note saying so", async () => {
		const { user, member, guild, note } = world();
		guild.members.ban.mockRejectedValueOnce(refusal(RESTJSONErrorCodes.MissingPermissions));

		await expect(
			softbanUser(guild as never, user as never, member as never, MOD, 60_000, "spam"),
		).rejects.toBeInstanceOf(DiscordAPIError);
		expect(deactivateSoftban).toHaveBeenCalledTimes(1);
		expect(note.delete).toHaveBeenCalledTimes(1);
	});
});

describe("looking a ban up", () => {
	/** The cache still held a ban lifted a moment before, so somebody just unbanned was "already banned for good". */
	it("asks Discord rather than the cache", async () => {
		const { user, guild } = world();

		await banUser(guild as never, user as never, null, MOD, "spam");

		expect(guild.bans.fetch).toHaveBeenCalledWith({ user: user.id, force: true, cache: false });
	});

	it("takes no answer for neither banned nor free", async () => {
		const { user, guild } = world({ alreadyBanned: true });
		guild.bans.fetch.mockRejectedValue(new Error("aborted"));
		jest.mocked(getActiveSoftban).mockResolvedValueOnce({} as never);

		await expect(softbanUser(guild as never, user as never, null, MOD, 60_000, "spam")).rejects.toThrow("aborted");
		await expect(revokeSoftban(guild as never, user.id, MOD)).rejects.toThrow("aborted");
		expect([jest.mocked(createSoftban).mock.calls, jest.mocked(deactivateSoftban).mock.calls]).toEqual([[], []]);
	});
});

describe("revokeSoftban", () => {
	it("keeps the softban when Discord refuses to lift the ban", async () => {
		const { user, guild } = world({ alreadyBanned: true });
		jest.mocked(getActiveSoftban).mockResolvedValueOnce({} as never);
		guild.bans.remove.mockRejectedValueOnce(refusal(RESTJSONErrorCodes.MissingPermissions));

		await expect(revokeSoftban(guild as never, user.id, MOD)).rejects.toBeInstanceOf(DiscordAPIError);
		expect(deactivateSoftban).not.toHaveBeenCalled();
	});
});

describe("timeouts", () => {
	it("refuses a length Discord will not take, before telling anybody", async () => {
		const { member, guild } = world();

		await expect(timeoutMember(guild as never, member as never, MOD, 29 * 86_400_000, "spam")).rejects.toThrow(
			/28 days/,
		);
		const typed = timeoutAndSay(Object.assign(member, { guild }) as never, member.user as never, "soon", "spam");
		await expect(typed).rejects.toThrow(/not valid/);
		expect(member.user.send).not.toHaveBeenCalled();
	});

	it("tells nobody they were timed out when Discord refuses it", async () => {
		const { member, guild } = world();
		member.timeout.mockRejectedValueOnce(new Error("Missing Permissions"));

		await expect(timeoutMember(guild as never, member as never, MOD, 60_000, "spam")).rejects.toThrow();
		expect(member.user.send).not.toHaveBeenCalled();
	});

	/** Discord leaves a timeout that ran out in the past rather than clearing it, so it read as still running. */
	it("refuses to lift a timeout that has already run out, before telling anybody", async () => {
		const { member, guild } = world();
		member.communicationDisabledUntilTimestamp = Date.now() - 60_000;

		await expect(removeTimeout(guild as never, member as never, MOD, "Served its time")).rejects.toThrow(
			/not currently timed out/,
		);
		expect([member.timeout.mock.calls.length, member.user.send.mock.calls.length]).toEqual([0, 0]);
	});

	it("tells the member their timeout was lifted in words that read as news, not as something done to them", async () => {
		const { member, guild } = world();
		member.communicationDisabledUntilTimestamp = Date.now() + 60_000;

		await removeTimeout(guild as never, member as never, MOD, "Served its time");

		const [message] = member.user.send.mock.calls[0] as unknown as [{ embeds: { toJSON(): { title?: string } }[] }];
		expect(message.embeds[0]?.toJSON().title).toContain("Your timeout in Test Server was lifted");
	});
});
