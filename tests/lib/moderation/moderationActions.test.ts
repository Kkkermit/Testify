import { DiscordAPIError, type GuildMember, RESTJSONErrorCodes } from "discord.js";
import { type CommandInput } from "@core/command";
import { UserFacingError } from "@core/errors";
import { assertModeratable, dmEmbed, memberIn, notifyTarget } from "@lib/moderation/moderationActions.util";
import {
	BOT_ID,
	createMockGuild,
	createMockInteraction,
	createMockMember,
	createMockUser,
	GUILD_ID,
	OWNER_ID,
	USER_ID,
} from "@tests/helpers/mocks";

/** A member at a given role height, in a guild whose owner and bot are configurable. */
function scene(options: {
	moderatorPosition?: number;
	targetPosition?: number;
	botPosition?: number;
	moderatorId?: string;
	targetId?: string;
	guildOwnerId?: string;
}): { ctx: CommandInput; target: GuildMember } {
	const {
		moderatorPosition = 10,
		targetPosition = 5,
		botPosition = 20,
		moderatorId = USER_ID,
		targetId = "900000000000000009",
		guildOwnerId = OWNER_ID,
	} = options;

	// `asMember()` needs `guild`, or the hierarchy checks are never reached.
	const at = (position: number, id: string, guild: unknown): GuildMember =>
		createMockMember({ id, guild, roles: { highest: { position } } } as never);

	const guild = createMockGuild({ ownerId: guildOwnerId });
	(guild as { members: unknown }).members = { me: at(botPosition, BOT_ID, guild) };

	const target = at(targetPosition, targetId, guild);

	const ctx = createMockInteraction({
		overrides: {
			user: createMockUser({ id: moderatorId }),
			member: at(moderatorPosition, moderatorId, guild),
			guild,
			client: { user: { id: BOT_ID } },
		} as never,
	}) as unknown as CommandInput;

	return { ctx, target };
}

describe("assertModeratable", () => {
	/** Skipping the bot's own height hands the user Discord's raw API error, and Discord refuses an equal role too. */
	it("refuses the moderator themselves, the bot, the server owner, and anybody at or above the moderator or the bot", () => {
		const cases: Record<string, Parameters<typeof scene>[0]> = {
			themselves: { targetId: USER_ID },
			"the bot": { targetId: BOT_ID },
			"the server owner": { targetId: GUILD_ID, guildOwnerId: GUILD_ID },
			"somebody above the moderator": { moderatorPosition: 3, targetPosition: 9 },
			"somebody level with the moderator": { moderatorPosition: 5, targetPosition: 5 },
			"somebody above the bot": { moderatorPosition: 30, targetPosition: 20, botPosition: 10 },
		};

		const allowed = Object.entries(cases).filter(([, options]) => {
			const { ctx, target } = scene(options);
			try {
				assertModeratable(ctx, target);
				return true;
			} catch (error) {
				return !(error instanceof UserFacingError);
			}
		});

		expect(allowed.map(([name]) => name)).toEqual([]);
		const owner = scene(cases["the server owner"] ?? {});
		expect(() => assertModeratable(owner.ctx, owner.target)).toThrow(/server owner/i);
	});

	/** The owner outranks everyone regardless of where their role sits. */
	it("lets the server owner moderate someone above them", () => {
		const { ctx, target } = scene({ moderatorId: OWNER_ID, moderatorPosition: 1, targetPosition: 9 });
		expect(() => assertModeratable(ctx, target)).not.toThrow();
	});
});

describe("memberIn", () => {
	/** A failed lookup read as "they have left", so a moderator could ban somebody above them while Discord was slow. */
	it("says somebody is not here only when Discord does, or when no ID is that large", async () => {
		const guild = { members: { fetch: jest.fn() } };
		const { UnknownMember, InvalidFormBodyOrContentType } = RESTJSONErrorCodes;
		for (const code of [UnknownMember, InvalidFormBodyOrContentType]) {
			guild.members.fetch.mockRejectedValueOnce(new DiscordAPIError({ code, message: "" }, code, 400, "GET", "", {}));
			await expect(memberIn(guild as never, USER_ID)).resolves.toBeNull();
		}

		guild.members.fetch.mockRejectedValueOnce(new Error("Service Unavailable"));
		await expect(memberIn(guild as never, USER_ID)).rejects.toThrow("Service Unavailable");
	});
});

describe("notifyTarget", () => {
	/** Closed DMs are normal, not an error the command should fail on. */
	it("answers nothing rather than throwing when DMs are closed", async () => {
		const user = createMockUser({ send: jest.fn(() => Promise.reject(new Error("Cannot send messages"))) });
		await expect(notifyTarget(user, {} as never)).resolves.toBeNull();
	});
});

describe("dmEmbed", () => {
	const base = {
		action: "banned from Test Server",
		guild: createMockGuild(),
		by: "mod",
		reason: "spamming",
	};

	/** The recipient already knows who they are; they need to know where and why. */
	it("names the server and the reason, not the recipient", () => {
		const data = dmEmbed(base).toJSON();

		expect(data.fields?.map((field) => field.name)).toEqual(["Server", "Moderator", "Reason"]);
		expect(JSON.stringify(data)).toContain("spamming");
	});
});
