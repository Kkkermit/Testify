import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { announceGuildChange, buildGuildEmbed } from "@lib/bot/guildLifecycle.util";
import { createMockClient, createMockGuild, createMockUser, mockCollection, OWNER_ID } from "@tests/helpers/mocks";

function guildWith(overrides: Record<string, unknown> = {}): Guild {
	const inviteChannel = {
		isTextBased: () => true,
		permissionsFor: () => ({ has: () => true }),
		id: "chan",
	};

	return createMockGuild({
		name: "Test Server",
		memberCount: 250,
		joinedAt: new Date("2025-06-01T12:00:00Z"),
		channels: { cache: mockCollection([["chan", inviteChannel]]) },
		invites: { create: jest.fn(() => Promise.resolve({ url: "https://discord.gg/abc" })) },
		iconURL: jest.fn(() => "https://cdn.discord/icon.png"),
		bannerURL: jest.fn(() => null),
		premiumTier: 2,
		premiumSubscriptionCount: 9,
		preferredLocale: "en-GB",
		...overrides,
	} as never);
}

function clientWith(servers: number, overrides: Record<string, unknown> = {}): TestifyClient {
	return createMockClient({
		guilds: { cache: { size: servers } },
		users: { fetch: jest.fn(() => Promise.resolve(createMockUser({ id: OWNER_ID, username: "owner" }))) },
		user: { username: "Testify" },
		logger: { info: jest.fn(), warn: jest.fn() },
		env: { DISCORD_OWNER_IDS: [] },
		...overrides,
	} as never);
}

describe("buildGuildEmbed", () => {
	/** An invite to a server the bot has left is useless and often unauthorised. */
	it("does not try to create an invite when leaving", async () => {
		const guild = guildWith();
		await buildGuildEmbed(clientWith(1), guild, "left");

		expect(guild.invites.create).not.toHaveBeenCalled();
	});

	/** Asked for as a member, the owner of a server the bot had left was always "Unknown". */
	it("names the owner of a server the bot has left, and says when it joined", async () => {
		const data = (await buildGuildEmbed(clientWith(1), guildWith(), "left")).toJSON();

		expect(JSON.stringify(data.fields)).toContain("@owner");
		expect(data.fields?.find((field) => field.name === "Joined")?.value).toMatch(/<t:\d+:R>/);
	});

	it("falls back to the owner ID when the owner cannot be fetched", async () => {
		const client = clientWith(1, { users: { fetch: jest.fn(() => Promise.reject(new Error("Unknown user"))) } });
		const data = (await buildGuildEmbed(client, guildWith(), "joined")).toJSON();

		expect(JSON.stringify(data.fields)).toContain("Unknown");
	});

	it("carries on when creating the invite is refused", async () => {
		const guild = guildWith({ invites: { create: jest.fn(() => Promise.reject(new Error("Missing Access"))) } });

		await expect(buildGuildEmbed(clientWith(1), guild, "joined")).resolves.toBeDefined();
	});
});

describe("announceGuildChange", () => {
	it("skips a channel it cannot send to", async () => {
		const send = jest.fn();
		const client = clientWith(1, {
			env: { DISCORD_OWNER_IDS: [], CHANNEL_GUILD_LOG: "123" },
			channels: {
				fetch: jest.fn(() => Promise.resolve({ isTextBased: () => true, isSendable: () => false, send })),
			},
		});

		await announceGuildChange(client, guildWith(), "joined");

		expect(send).not.toHaveBeenCalled();
	});
});
