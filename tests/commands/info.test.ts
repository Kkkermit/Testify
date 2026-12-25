import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import helpCommand from "@commands/info/help.command";
import permissions from "@commands/info/permissions.command";
import roleInfo from "@commands/info/roleInfo.command";
import { defineCommand } from "@core/command";
import {
	createMockClient,
	createMockGuild,
	createMockInteraction,
	createMockMember,
	createMockRole,
} from "@tests/helpers/mocks";

jest.mock("@database/repositories/prefixRepository", () => ({ getPrefix: () => Promise.resolve("!") }));

const embedOf = (sent: Record<string, unknown>[]) =>
	(sent[0]?.embeds as { data: { description?: string; fields?: { name: string; value: string }[] } }[])[0]!.data;

/** The list ran past what a field holds, so an admin's stopped half-way through a name. */
it("/permissions names every permission once, however many there are", async () => {
	const member = createMockMember();
	const guild = createMockGuild({ members: { fetch: () => Promise.resolve(member) } } as never);
	const interaction = createMockInteraction({ overrides: { guild } });

	await permissions.run?.(interaction, createMockClient());

	const { description = "" } = embedOf(interaction.sent);
	const named = description.match(/`[^`]+`/g) ?? [];
	const bits = new Set(Object.values(PermissionFlagsBits)).size;
	expect(named).toHaveLength(bits);
	expect(new Set(named).size).toBe(bits);
	expect(description).toContain(`Granted (${String(bits)})`);
	expect(description).toMatch(/Denied \(0\)\nNone$/);
});

describe("/role-info", () => {
	const role = createMockRole({
		id: "9",
		colors: { primaryColor: 0 } as never,
		createdAt: new Date(),
		permissions: new PermissionsBitField(PermissionFlagsBits.ManageGuildExpressions),
	});
	const membersFor = async (fetchMemberCounts: () => Promise<Collection<string, number>>) => {
		const guild = createMockGuild({ roles: { cache: new Collection([["9", role]]), fetchMemberCounts } } as never);
		const interaction = createMockInteraction({ options: { role }, overrides: { guild } });
		await roleInfo.run?.(interaction, createMockClient());
		return embedOf(interaction.sent).fields?.find((field) => field.name === "Members")?.value;
	};

	/** The bot meets members as they speak, so the role's own list said 0 for a role a whole server held. */
	it("counts everybody holding the role, not only the members the bot has met", async () => {
		expect(await membersFor(() => Promise.resolve(new Collection([["9", 1_234]])))).toBe("1,234");
	});

	it("falls back to the members it has met when Discord does not answer", async () => {
		expect(await membersFor(() => Promise.reject(new Error("down")))).toBe("0");
	});
});

/** The help centre leaves the bot owner's commands out, and typing one's name showed it to anybody. */
it("/help names an owner's command only to an owner", async () => {
	const secret = defineCommand({ name: "secret", description: "d", category: "owner", run: jest.fn() });
	const client = createMockClient({ commands: new Collection([["secret", secret]]) });
	const interaction = createMockInteraction({ options: { query: "secret" } });
	const respond = jest.fn(() => Promise.resolve());

	await expect(helpCommand.run?.(interaction, client)).rejects.toThrow(/Nothing matches/);
	await helpCommand.autocomplete?.({ options: { getFocused: () => "sec" }, respond } as never, client);

	expect(respond).toHaveBeenCalledWith([]);
});
