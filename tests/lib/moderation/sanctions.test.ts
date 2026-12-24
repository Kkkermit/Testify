import { DiscordAPIError } from "discord.js";
import { UserFacingError } from "@core/errors";
import { createSoftban, deactivateSoftban, getActiveSoftban } from "@database/repositories/moderationRepository";
import { recordCase } from "@lib/moderation/caseActions.util";
import {
	banUser,
	kickMember,
	removeTimeout,
	revokeSoftban,
	softbanUser,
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

function world(options: { reachable?: boolean; alreadyBanned?: boolean } = {}) {
	const reachable = options.reachable !== false;
	const user = { id: "100000000000000002", username: "someone", send: jest.fn(() => Promise.resolve()) };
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
				options.alreadyBanned === true ? Promise.resolve({ user }) : Promise.reject(new Error("none")),
			),
			remove: jest.fn(() => Promise.resolve()),
		},
		members: { ban: jest.fn(() => Promise.resolve()) },
	};

	return { user, member, guild };
}

beforeEach(() => {
	jest.clearAllMocks();
});

/** One given in the middle of another was lifted, or ended early, by the other finishing. */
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
		member.kick.mockRejectedValueOnce(
			new DiscordAPIError({ message: "Unknown Member", code: 10007 }, 10007, 404, "DELETE", "u", {}),
		);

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

		await expect(banUser(guild as never, user as never, null, MOD, "spam")).resolves.toEqual({ notified: false });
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

describe("revokeSoftban", () => {
	it("keeps the softban when Discord refuses to lift the ban", async () => {
		const { user, guild } = world({ alreadyBanned: true });
		jest.mocked(getActiveSoftban).mockResolvedValueOnce({} as never);
		guild.bans.remove.mockRejectedValueOnce(new Error("50013"));

		await expect(revokeSoftban(guild as never, user.id, MOD)).rejects.toThrow("50013");
		expect(deactivateSoftban).not.toHaveBeenCalled();
	});
});

describe("timeouts", () => {
	it("refuses a length Discord will not take, before telling anybody", async () => {
		const { member, guild } = world();

		await expect(timeoutMember(guild as never, member as never, MOD, 29 * 86_400_000, "spam")).rejects.toThrow(
			/28 days/,
		);
		await expect(timeoutMember(guild as never, member as never, MOD, 0, "spam")).rejects.toThrow(/not valid/);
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
