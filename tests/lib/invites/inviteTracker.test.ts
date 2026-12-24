import { Collection, type Guild, PermissionsBitField } from "discord.js";
import { getInviteSettings, recordJoin } from "@database/repositories/inviteRepository";
import { primeInvites, trackJoin } from "@lib/invites/inviteTracker.util";

jest.mock("@database/repositories/inviteRepository", () => ({
	getInviteSettings: jest.fn(),
	markLeft: jest.fn(() => Promise.resolve()),
	recordJoin: jest.fn(() => Promise.resolve()),
	standingOf: jest.fn(() => Promise.resolve({ joins: 3, left: 1 })),
}));

const GUILD = "900000000000000001";
const LOG = "400000000000000009";

function invite(code: string, uses: number, inviterId = "100000000000000001") {
	return [code, { code, uses, inviterId, inviter: { username: "kermit" }, expiresTimestamp: null }] as const;
}

function world(uses: { abc: number; def: number }[]) {
	const channel = { isSendable: () => true, send: jest.fn(() => Promise.resolve()) };
	let read = 0;
	const guild = {
		id: GUILD,
		vanityURLCode: null,
		members: { me: { permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageGuild) } },
		invites: {
			fetch: jest.fn(() => {
				const counts = uses[Math.min(read, uses.length - 1)] ?? { abc: 0, def: 0 };
				read += 1;
				return Promise.resolve(
					new Collection([invite("abc", counts.abc), invite("def", counts.def, "100000000000000003")]),
				);
			}),
		},
		channels: { fetch: jest.fn(() => Promise.resolve(channel)) },
	};
	const member = {
		id: "100000000000000002",
		guild,
		user: { username: "__kate__", bot: false },
		toString: () => "<@2>",
	};
	const client = { user: { id: "200000000000000001" }, logger: { warn: jest.fn(), debug: jest.fn() } };

	return { guild: guild as never, member: member as never, client: client as never, channel };
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getInviteSettings).mockResolvedValue({ enabled: true, logChannelId: LOG });
});

describe("trackJoin", () => {
	it("credits the invite whose uses went up, and announces it without pinging or formatting the name", async () => {
		const { guild, member, client, channel } = world([
			{ abc: 3, def: 1 },
			{ abc: 4, def: 1 },
		]);
		await primeInvites(guild);

		await trackJoin(client, member);

		expect(recordJoin).toHaveBeenCalledWith(
			expect.objectContaining({ memberId: "100000000000000002", inviterId: "100000000000000001", code: "abc" }),
		);
		expect(channel.send).toHaveBeenCalledWith(
			expect.objectContaining({
				content: expect.stringContaining("(\\_\\_kate\\_\\_)"),
				allowedMentions: { parse: [] },
			}),
		);
	});

	it.each([
		["credits one invite with its whole crowd", [{ abc: 6, def: 1 }], ["abc", "abc", "abc"]],
		[
			"guesses nobody in a crowd on two invites",
			[
				{ abc: 4, def: 2 },
				{ abc: 5, def: 2 },
			],
			[null, null, null],
		],
	])("%s", async (_name, looks, codes) => {
		const { guild, member, client } = world([{ abc: 3, def: 1 }, ...looks]);
		await primeInvites(guild);

		await Promise.all([trackJoin(client, member), trackJoin(client, member), trackJoin(client, member)]);

		expect(jest.mocked(recordJoin).mock.calls.map(([join]) => join.code)).toEqual(codes);
	});

	/** The honeypot sends whoever it removes an invite of the bot's own, and the bot is not somebody who brings people in. */
	it("credits nobody with an invite the bot made, and says whose it was", async () => {
		const { guild, member, client, channel } = world([]);
		const own = (uses: number) => new Collection([invite("back", uses, "200000000000000001")]);
		jest.mocked((guild as Guild).invites.fetch).mockResolvedValueOnce(own(0) as never);
		await primeInvites(guild);
		jest.mocked((guild as Guild).invites.fetch).mockResolvedValueOnce(own(1) as never);

		await trackJoin(client, member);

		expect(recordJoin).toHaveBeenCalledWith(expect.objectContaining({ inviterId: null, code: "back" }));
		expect(channel.send).toHaveBeenCalledWith(
			expect.objectContaining({ content: expect.stringContaining("an invite I made") }),
		);
	});

	/** It vanishes from the list as one that was used up does, and an unused way back from the honeypot always runs out. */
	it("does not take an invite that ran out for one that was used", async () => {
		const { guild, member, client } = world([]);
		const [code, ended] = invite("ended", 0);
		const before = new Collection([[code, { ...ended, expiresTimestamp: Date.now() - 1 }]]);
		jest.mocked((guild as Guild).invites.fetch).mockResolvedValueOnce(before as never);
		await primeInvites(guild);
		jest.mocked((guild as Guild).invites.fetch).mockResolvedValueOnce(new Collection() as never);

		await trackJoin(client, member);

		expect(recordJoin).toHaveBeenCalledWith(expect.objectContaining({ inviterId: null, code: null }));
	});

	/** After a restart nothing has been seen to compare with, so the join is recorded as unknown rather than guessed. */
	it("records an unknown invite when there was nothing to compare against", async () => {
		const { member, client } = world([{ abc: 4, def: 1 }]);

		await trackJoin(client, member);

		expect(recordJoin).toHaveBeenCalledWith(expect.objectContaining({ inviterId: null, code: null }));
	});

	it("records nothing while tracking is off, or for a bot", async () => {
		const { member, client } = world([{ abc: 1, def: 1 }]);
		jest.mocked(getInviteSettings).mockResolvedValueOnce({ enabled: false, logChannelId: null });

		await trackJoin(client, member);
		await trackJoin(client, { ...(member as object), user: { username: "bot", bot: true } } as never);

		expect(recordJoin).not.toHaveBeenCalled();
	});
});
