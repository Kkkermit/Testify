import {
	DiscordAPIError,
	MessageFlags,
	PermissionFlagsBits,
	PermissionsBitField,
	RESTJSONErrorCodes,
} from "discord.js";
import auditPost from "@buttons/auditPost";
import { disabledInGuild } from "@database/repositories/commandToggleRepository";
import { createMockClient, createMockGuild, createMockMember, createMockUser } from "@tests/helpers/mocks";

jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/commandToggleRepository", () => ({
	disabledGlobally: jest.fn(() => Promise.resolve([])),
	disabledInGuild: jest.fn(() => Promise.resolve([])),
}));

const PRESSER = "100000000000000001";
const TARGET = createMockUser({ id: "300000000000000003", username: "bob" });

const refusal = (code: number): DiscordAPIError =>
	new DiscordAPIError({ code, message: "No" }, code, 404, "GET", "", {});

interface Setup {
	held?: bigint[];
	banned?: boolean;
	here?: boolean;
}

function pressing({ held = [], banned = false, here = false }: Setup) {
	const member = createMockMember({ id: TARGET.id, user: TARGET, roles: { highest: { position: 1 } } as never });
	const guild = createMockGuild({
		members: {
			me: null,
			fetch: () => (here ? Promise.resolve(member) : Promise.reject(refusal(RESTJSONErrorCodes.UnknownMember))),
		},
		bans: {
			fetch: () =>
				banned ? Promise.resolve({ user: TARGET }) : Promise.reject(refusal(RESTJSONErrorCodes.UnknownBan)),
		},
		client: createMockClient(),
	} as never);
	Object.assign(member, { guild });
	return {
		guild,
		guildId: guild.id,
		user: createMockUser({ id: PRESSER, username: "mandy" }),
		member: createMockMember({ id: PRESSER, guild, roles: { highest: { position: 10 } } as never }),
		memberPermissions: new PermissionsBitField(held),
		appPermissions: new PermissionsBitField(PermissionsBitField.All),
		inCachedGuild: () => true,
		isModalSubmit: () => false,
		reply: jest.fn((_answer: { flags?: number }) => Promise.resolve()),
		showModal: jest.fn(() => Promise.resolve()),
	};
}

async function press(action: string, setup: Setup) {
	const interaction = pressing(setup);
	const client = createMockClient({ users: { fetch: () => Promise.resolve(TARGET) } } as never);
	await auditPost.run(interaction as never, { client, action, args: [TARGET.id] });
	return interaction;
}

const answerOf = ({ reply }: ReturnType<typeof pressing>): string => JSON.stringify(reply.mock.calls);

describe("the buttons under a log post", () => {
	it("ask of whoever presses what the command would, and answer only to them", async () => {
		const asks = {
			cases: "moderate members",
			warn: "moderate members",
			timeout: "moderate members",
			unban: "ban members",
		};

		for (const [action, permission] of Object.entries(asks)) {
			const interaction = await press(action, { here: true, banned: true });

			expect(interaction.showModal).not.toHaveBeenCalled();
			expect(answerOf(interaction)).toContain(permission);
			expect(interaction.reply.mock.calls[0]?.[0].flags).toBe(MessageFlags.Ephemeral);
		}
	});

	it("follow the server's switch for the command", async () => {
		const held = [PermissionFlagsBits.ModerateMembers];
		jest.mocked(disabledInGuild).mockResolvedValueOnce(["warn"]);

		const interaction = await press("warn", { held, here: true });

		expect(interaction.showModal).not.toHaveBeenCalled();
		expect(interaction.reply).toHaveBeenCalledTimes(1);
	});

	it("open the command's own form for a moderator, and only about somebody still there", async () => {
		const held = [PermissionFlagsBits.ModerateMembers];

		expect((await press("timeout", { held, here: true })).showModal).toHaveBeenCalledTimes(1);
		await expect(press("timeout", { held })).rejects.toThrow(/not in this server/);
	});

	it("offer to unban only somebody still banned", async () => {
		const held = [PermissionFlagsBits.BanMembers];

		expect((await press("unban", { held, banned: true })).showModal).toHaveBeenCalledTimes(1);
		await expect(press("unban", { held })).rejects.toThrow(/not banned/);
	});
});
