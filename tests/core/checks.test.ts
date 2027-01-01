import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import economy from "@commands/economy/create.command";
import lottery from "@commands/economy/lottery.command";
import realMusic from "@commands/music/music.command";
import {
	checkCasinoPlay,
	checkCommand,
	checkContextMenu,
	checkMusicControl,
	clearCooldowns,
	OWNER_ONLY_REFUSAL,
	refusalText,
} from "@core/checks";
import { type Command, type CommandInput, defineCommand, dispatch } from "@core/command";
import { PrefixInteraction } from "@core/prefix";
import { refusalEmbed } from "@lib/discord/embeds.util";
import {
	createMockChannel,
	createMockClient,
	createMockGuild,
	createMockInteraction,
	createMockMember,
	createMockMessage,
	OWNER_ID,
	USER_ID,
} from "@tests/helpers/mocks";

const findBlacklistEntry = jest.fn<Promise<{ reason: string; createdAt?: Date } | null>, []>(() =>
	Promise.resolve(null),
);

jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: () => findBlacklistEntry(),
	clearBlacklistCache: jest.fn(),
}));

const offGlobally = jest.fn<Promise<string[]>, []>(() => Promise.resolve([]));
const offInGuild = jest.fn<Promise<string[]>, []>(() => Promise.resolve([]));

jest.mock("@database/repositories/commandToggleRepository", () => ({
	disabledGlobally: () => offGlobally(),
	disabledInGuild: () => offInGuild(),
	purgeCommandToggles: jest.fn(),
	clearCommandToggleCache: jest.fn(),
}));

const musicSettings = jest.fn<Promise<{ enabled: boolean; djRoleIds: string[] } | null>, []>(() =>
	Promise.resolve(null),
);

jest.mock("@database/repositories/musicSettingsRepository", () => ({
	getMusicSettings: () => musicSettings(),
	saveMusicSettings: jest.fn(),
	clearMusicSettingsCache: jest.fn(),
	purgeMusicSettings: jest.fn(),
}));

const casinoSettings = jest.fn<
	Promise<{ enabled: boolean; disabledGames: string[]; minBet: number; maxBet: number | null } | null>,
	[]
>(() => Promise.resolve(null));

const antiLink = jest.fn<Promise<{ bypassPermission: string } | null>, []>(() => Promise.resolve(null));

jest.mock("@database/repositories/antiLinkRepository", () => ({
	getAntiLink: () => antiLink(),
	purgeAntiLink: jest.fn(),
}));

jest.mock("@database/repositories/casinoRepository", () => ({
	getCasinoSettings: () => casinoSettings(),
	purgeCasino: jest.fn(),
}));

const plain = defineCommand({ name: "ping", description: "Pings.", category: "info", run: jest.fn() });

const music = defineCommand({
	name: "music",
	description: "Controls the player.",
	category: "music",
	subcommands: [
		{ name: "skip", description: "Skips.", run: jest.fn() },
		{
			name: "system",
			description: "Settings.",
			permissions: [PermissionFlagsBits.ManageGuild],
			run: jest.fn(),
		},
	],
});

/** A server where the bot itself holds no permissions at all. */
function withPowerlessBot(): ReturnType<typeof createMockInteraction> {
	const me = createMockMember({ permissions: new PermissionsBitField(0n) });
	return createMockInteraction({ overrides: { guild: createMockGuild({ members: { me } as never }) } });
}

/** `permissions` as a bitfield string is the shape an uncached member arrives in. */
function memberWith(permissions: bigint, roles: string[] = []): { member: never } {
	return { member: { permissions: permissions.toString(), roles } as never };
}

async function refusalFor(interaction: CommandInput, command: Command, client = createMockClient()) {
	return (await checkCommand(interaction, command, client))?.failure ?? null;
}

// `mockResolvedValue` outlives the test that set it, so every suite below starts from the same answers.
beforeEach(() => {
	clearCooldowns();
	findBlacklistEntry.mockResolvedValue(null);
	offGlobally.mockResolvedValue([]);
	offInGuild.mockResolvedValue([]);
	musicSettings.mockResolvedValue(null);
	casinoSettings.mockResolvedValue(null);
	antiLink.mockResolvedValue(null);
});

describe("checkCommand", () => {
	it("lets an ordinary command through", async () => {
		expect(await refusalFor(createMockInteraction(), plain)).toBeNull();
	});

	/** A bare "blocked, reason: x" line left people unsure whether the block was for one server or everywhere. */
	it("blocks a blacklisted user and says why, since when, how far it reaches and who can lift it", async () => {
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming", createdAt: new Date(1_700_000_000_000) });

		const refusal = await refusalFor(createMockInteraction(), plain);
		const built = refusalEmbed(refusal!).toJSON();
		const byName = Object.fromEntries((built.fields ?? []).map((field) => [field.name, field.value]));

		expect(built.title).toContain("You are blocked from");
		expect(built.description).toContain("any other");
		expect(byName.Reason).toBe("Spamming");
		expect(byName["Blocked since"]).toBe("<t:1700000000:D> (<t:1700000000:R>)");
		expect(byName["Think this is a mistake?"]).toContain("only way to have the block lifted");
		expect(built.description).toContain("/delete-my-data");
		expect(built.description).toContain("does not lift the block");
		expect(built.color).toBe(refusalEmbed("x").toJSON().color);
		expect(refusalText({ failure: refusal!, reason: "blacklisted", detail: null })).toContain("**Reason:** Spamming");
	});

	/** Somebody blocked by mistake has nobody to ask unless the refusal names the owners. */
	it("names every owner Discord can find as the people to ask", async () => {
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming", createdAt: new Date() });
		const client = createMockClient({
			env: { DISCORD_OWNER_IDS: ["100000000000000001", "100000000000000002", "100000000000000003"] },
			users: {
				fetch: jest.fn((id: string) =>
					id === "100000000000000003"
						? Promise.reject(new Error("Unknown User"))
						: Promise.resolve({ username: `owner${id.slice(-1)}` }),
				),
			},
		} as never);

		const refusal = await refusalFor(createMockInteraction(), plain, client);
		const fields = refusalEmbed(refusal!).toJSON().fields ?? [];

		expect(fields.find((field) => field.name === "Think this is a mistake?")?.value).toContain(
			"Contact **owner1** or **owner2**, the bot's owners.",
		);
	});

	it("names a lone owner as the one to ask, and asks for the owner when Discord finds nobody", async () => {
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming", createdAt: new Date() });
		const askedOf = async (found: boolean): Promise<string | undefined> => {
			const client = createMockClient({
				env: { DISCORD_OWNER_IDS: ["100000000000000001"] },
				users: {
					fetch: jest.fn(() =>
						found ? Promise.resolve({ username: "owner1" }) : Promise.reject(new Error("Unknown User")),
					),
				},
			} as never);
			const fields = refusalEmbed((await refusalFor(createMockInteraction(), plain, client))!).toJSON().fields ?? [];
			return fields.find((field) => field.name === "Think this is a mistake?")?.value;
		};

		expect(await askedOf(true)).toContain("Contact **owner1**, the bot's owner.");
		expect(await askedOf(false)).toContain("Contact the bot's owner.");
	});

	/** Deleting your own data is the one thing the blacklist does not take away, and no server can switch it off. */
	it("lets anybody delete their data, blacklisted or not, wherever commands are switched off", async () => {
		const erase = { ...plain, name: "delete-my-data" };
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming", createdAt: new Date() });
		offGlobally.mockResolvedValue(["delete-my-data", "ping"]);
		offInGuild.mockResolvedValue(["delete-my-data", "ping"]);

		expect(await refusalFor(createMockInteraction(), erase)).toBeNull();
		expect(await refusalFor(createMockInteraction(), plain)).not.toBeNull();
	});

	/** A blacklisted or paused refusal used to come first, so an attempt at `/eval` went unrecorded. */
	it("records every refused owner-only attempt, whatever else would have refused it", async () => {
		const command = { ...plain, ownerOnly: true };
		const warn = jest.fn();
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming" });
		const client = createMockClient({ paused: true, logger: { warn } } as never);

		expect(await refusalFor(createMockInteraction(), command, client)).toBe(OWNER_ONLY_REFUSAL);
		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({ userId: USER_ID }),
			expect.stringContaining("[OWNER_COMMAND]"),
		);
	});

	it("lets an owner run an owner-only command, and records nothing", async () => {
		const command = { ...plain, ownerOnly: true };
		const warn = jest.fn();
		const interaction = createMockInteraction({ overrides: { user: { id: OWNER_ID } as never } });

		expect(await refusalFor(interaction, command, createMockClient({ logger: { warn } } as never))).toBeNull();
		expect(warn).not.toHaveBeenCalled();
	});

	/** A thread has no age restriction of its own, so one in an age-restricted channel refused every such command. */
	it("lets an age-restricted command run only in an age-restricted channel, judging a thread by its parent", async () => {
		const command = { ...plain, nsfw: true };
		const inChannel = (channel: ReturnType<typeof createMockChannel>) =>
			createMockInteraction({ overrides: { channel } });
		const inThread = (nsfw: boolean) =>
			inChannel(createMockChannel({ isThread: () => true, parent: createMockChannel({ nsfw }) } as never));

		expect(await refusalFor(inChannel(createMockChannel({ nsfw: true })), command)).toBeNull();
		expect(await refusalFor(createMockInteraction(), command)).toContain("age-restricted");
		expect(await refusalFor(inThread(true), command)).toBeNull();
		expect(await refusalFor(inThread(false), command)).toContain("age-restricted");
	});

	/** Asked before the command starts, so a half-done action never reaches Discord for it to refuse. */
	it("names what the bot is missing, and lets the command run once the bot has it", async () => {
		const command = { ...plain, botPermissions: [PermissionFlagsBits.ManageRoles] };

		expect(await refusalFor(withPowerlessBot(), command)).toMatch(/I need.*manage roles/);
		expect(await refusalFor(createMockInteraction(), command)).toBeNull();
	});

	/** A role's permission was enough even where the channel takes it away, so the bot did what Discord would not. */
	it("asks what the member may do in this channel, not what their roles give them everywhere", async () => {
		const command = { ...plain, permissions: [PermissionFlagsBits.BanMembers] };
		const interaction = createMockInteraction({
			overrides: {
				member: { permissions: String(PermissionFlagsBits.BanMembers) } as never,
				memberPermissions: new PermissionsBitField(0n),
			},
		});

		expect(await refusalFor(interaction, command)).toContain("ban members");
	});

	it("takes a channel's override for the channel, never for the whole server", async () => {
		const overridden = (flag: bigint) =>
			createMockInteraction({
				overrides: { member: { permissions: "0" } as never, memberPermissions: new PermissionsBitField(flag) },
			});
		const roles = { ...plain, permissions: [PermissionFlagsBits.ManageRoles] };
		const messages = { ...plain, permissions: [PermissionFlagsBits.ManageMessages] };

		expect(await refusalFor(overridden(PermissionFlagsBits.ManageRoles), roles)).toContain("manage roles");
		expect(await refusalFor(overridden(PermissionFlagsBits.ManageMessages), messages)).toBeNull();
	});

	it("has no command post a link for a member who may not post one", async () => {
		antiLink.mockResolvedValue({ bypassPermission: "ManageMessages" });
		const text = { name: "note", description: "Anything.", type: "string" as const };
		const asked = (note: string, permissions = 0n) =>
			createMockInteraction({ options: { note }, overrides: memberWith(permissions) });
		const link = "see https://example.com";

		expect(await refusalFor(asked(link), { ...plain, options: [text] })).toContain("Links are not allowed");
		expect(await refusalFor(asked("see you at six"), { ...plain, options: [text] })).toBeNull();
		expect(await refusalFor(asked(link), { ...plain, options: [{ ...text, takesLinks: true }] })).toBeNull();
		expect(await refusalFor(asked(link, PermissionFlagsBits.ManageMessages), { ...plain, options: [text] })).toBeNull();
	});

	it("applies a cooldown, then lets it expire", async () => {
		const command = { ...plain, cooldown: 5_000 };
		const client = createMockClient();
		const now = jest.spyOn(Date, "now").mockReturnValue(1_000_000);

		expect(await refusalFor(createMockInteraction(), command, client)).toBeNull();
		now.mockReturnValue(1_004_999);
		expect(await refusalFor(createMockInteraction(), command, client)).toContain("Slow down");
		now.mockReturnValue(1_005_000);
		expect(await refusalFor(createMockInteraction(), command, client)).toBeNull();
	});

	it("does not put the owner on cooldown", async () => {
		const command = { ...plain, cooldown: 5_000 };
		const client = createMockClient();
		const owner = () => createMockInteraction({ overrides: { user: { id: OWNER_ID } as never } });

		expect(await refusalFor(owner(), command, client)).toBeNull();
		expect(await refusalFor(owner(), command, client)).toBeNull();
	});

	/** A cooldown keyed without the server let `/beg` in one server block `/beg` in another, whose economy is its own. */
	it("keeps cooldowns separate per server and per user", async () => {
		const command = { ...plain, cooldown: 5_000 };
		const client = createMockClient();
		const elsewhere = createMockInteraction({ overrides: { guildId: "400000000000000009" } });
		const somebodyElse = createMockInteraction({ overrides: { user: { id: USER_ID + "9" } as never } });

		await refusalFor(createMockInteraction(), command, client);

		expect(await refusalFor(elsewhere, command, client)).toBeNull();
		expect(await refusalFor(somebodyElse, command, client)).toBeNull();
	});

	/** A refused run is counted by its reason, so each gate has to say which one it is. */
	it("names why it refused, whichever gate refused", async () => {
		const cases: [string, () => Promise<unknown>][] = [
			["owner_only", () => checkCommand(createMockInteraction(), { ...plain, ownerOnly: true }, createMockClient())],
			["paused", () => checkCommand(createMockInteraction(), plain, createMockClient({ paused: true }))],
			[
				"blacklisted",
				() => {
					findBlacklistEntry.mockResolvedValueOnce({ reason: "Spamming", createdAt: new Date() });
					return checkCommand(createMockInteraction(), plain, createMockClient());
				},
			],
			[
				"off_everywhere",
				() => {
					offGlobally.mockResolvedValueOnce(["ping"]);
					return checkCommand(createMockInteraction(), plain, createMockClient());
				},
			],
			[
				"off_here",
				() => {
					offInGuild.mockResolvedValueOnce(["ping"]);
					return checkCommand(createMockInteraction(), plain, createMockClient());
				},
			],
			[
				"music",
				() => {
					musicSettings.mockResolvedValueOnce({ enabled: false, djRoleIds: [] });
					const skip = createMockInteraction({ subcommand: "skip" });
					return checkCommand(skip, music, createMockClient());
				},
			],
			[
				"guild_only",
				() =>
					checkCommand(createMockInteraction({ inGuild: false }), { ...plain, guildOnly: true }, createMockClient()),
			],
			["nsfw_only", () => checkCommand(createMockInteraction(), { ...plain, nsfw: true }, createMockClient())],
			[
				"you_lack",
				() =>
					checkCommand(
						createMockInteraction({ overrides: { member: { permissions: "0" } as never } }),
						{ ...plain, permissions: [PermissionFlagsBits.BanMembers] },
						createMockClient(),
					),
			],
			[
				"bot_lacks",
				() =>
					checkCommand(
						withPowerlessBot(),
						{ ...plain, botPermissions: [PermissionFlagsBits.ManageRoles] },
						createMockClient(),
					),
			],
			[
				"cooldown",
				async () => {
					const command = { ...plain, cooldown: 5_000 };
					const client = createMockClient();
					await checkCommand(createMockInteraction(), command, client);
					return checkCommand(createMockInteraction(), command, client);
				},
			],
		];

		const wrong: string[] = [];
		const details: Record<string, string> = {};
		for (const [reason, run] of cases) {
			clearCooldowns();
			const refusal = (await run()) as { reason: string; failure: unknown; detail: string | null } | null;
			if (refusal?.reason !== reason || refusal.failure === null) wrong.push(`${reason}: ${String(refusal?.reason)}`);
			if (typeof refusal?.detail === "string") details[reason] = refusal.detail;
		}
		expect(wrong).toEqual([]);
		// The rest are said in full by their reason.
		expect(details).toEqual({
			blacklisted: "Blocked for: Spamming",
			music: "Music is switched off in this server.",
			you_lack: "Needs Ban Members.",
			bot_lacks: "Needs Manage Roles.",
			cooldown: "Time left: 5 seconds.",
		});
	});
});

/** This is the gate, and it runs before the command body on both surfaces. */
describe("commands that have been switched off", () => {
	/** "Switched off" read as a fault the reader could fix; it is a pause the owner chose, and it may end. */
	it("says a command the owner switched off everywhere is under maintenance for now", async () => {
		offGlobally.mockResolvedValue(["ping"]);

		const refusal = await refusalFor(createMockInteraction(), plain);

		expect(refusal).toEqual({
			title: expect.stringMatching(/under maintenance/) as string,
			message: expect.stringMatching(/`\/ping` off for now\. It may come back/) as string,
		});
	});

	it("words a titled refusal as one piece of text where no heading fits", () => {
		const off = { reason: "off_everywhere", detail: null } as const;

		expect(refusalText({ ...off, failure: { title: "Under maintenance", message: "Back later." } })).toBe(
			"**Under maintenance**\nBack later.",
		);
		expect(refusalText({ ...off, failure: "Plain." })).toBe("Plain.");
	});

	it("refuses the bot owner too", async () => {
		offGlobally.mockResolvedValue(["ping"]);
		const interaction = createMockInteraction({ overrides: { user: { id: OWNER_ID } as never } });

		expect(await refusalFor(interaction, plain)).toMatchObject({
			title: expect.stringMatching(/maintenance/) as string,
		});
	});

	it("lets a command through when a different one is off", async () => {
		offGlobally.mockResolvedValue(["ban"]);
		offInGuild.mockResolvedValue(["rank"]);

		expect(await refusalFor(createMockInteraction(), plain)).toBeNull();
	});

	/** A server that switched off `/help` would have no way back inside Discord. */
	it("ignores a stored switch against a command the bot will not let go", async () => {
		const help = { ...plain, name: "help" };
		offGlobally.mockResolvedValue(["help"]);
		offInGuild.mockResolvedValue(["help"]);

		expect(await refusalFor(createMockInteraction(), help)).toBeNull();
	});

	/** A direct message has no guild list to consult, and looking one up under a null id would throw. */
	it("does not consult a server list outside a server", async () => {
		const interaction = createMockInteraction({ overrides: { guildId: null, guild: null } });
		offInGuild.mockResolvedValue(["ping"]);

		expect(await refusalFor(interaction, plain)).toBeNull();
		expect(offInGuild).not.toHaveBeenCalled();
	});
});

describe("the music system's own switch", () => {
	const skipping = { subcommand: "skip" } as const;

	/** Turning it off has to be reversible from inside Discord, or the server has no way back. */
	it("still lets the real `/music system` through while the system is off", async () => {
		musicSettings.mockResolvedValue({ enabled: false, djRoleIds: [] });
		const interaction = createMockInteraction({
			subcommand: "system",
			overrides: memberWith(PermissionsBitField.All),
		});

		expect(await refusalFor(interaction, realMusic)).toBeNull();
	});

	it("refuses somebody holding none of the DJ roles", async () => {
		musicSettings.mockResolvedValue({ enabled: true, djRoleIds: ["dj-role"] });
		const interaction = createMockInteraction({ ...skipping, overrides: memberWith(0n, ["other-role"]) });

		expect(await refusalFor(interaction, music)).toContain("DJ role");
	});

	it("lets somebody holding one of them through", async () => {
		musicSettings.mockResolvedValue({ enabled: true, djRoleIds: ["dj-role"] });
		const interaction = createMockInteraction({ ...skipping, overrides: memberWith(0n, ["dj-role"]) });

		expect(await refusalFor(interaction, music)).toBeNull();
	});

	it("never applies the gate to a command outside the music category", async () => {
		musicSettings.mockResolvedValue({ enabled: false, djRoleIds: [] });

		expect(await refusalFor(createMockInteraction(), plain)).toBeNull();
	});
});

describe("a prefix run that names no subcommand the command has", () => {
	const role = defineCommand({
		name: "role",
		description: "Roles.",
		category: "moderation",
		cooldown: 5_000,
		subcommands: [
			{ name: "add", description: "Adds.", run: jest.fn() },
			{ name: "remove", description: "Removes.", run: jest.fn() },
		],
	});
	const casino = defineCommand({
		name: "casino",
		description: "Games.",
		category: "casino",
		subcommands: [{ name: "roulette", description: "Spins.", run: jest.fn() }],
	});
	const typed = (command: typeof role, args: string[]) => new PrefixInteraction(createMockMessage(), command, args);

	/** `t?role @someone` threw out of the checks, so nobody was answered and the handler logged an error. */
	it("is refused with the subcommands to pick from, and costs no cooldown", async () => {
		const client = createMockClient();

		expect(await refusalFor(typed(role, [`<@${USER_ID}>`]), role, client)).toBe(
			"That command needs one of these after its name: `add` or `remove`.",
		);
		expect(await refusalFor(typed(role, []), role, client)).toContain("`add` or `remove`");
		expect(await refusalFor(typed(role, ["add", `<@${USER_ID}>`]), role, client)).toBeNull();
	});

	/** `t?welcome` was refused, so the panel its own `run` opens was out of reach on the prefix. */
	it("runs a command's own run when nothing follows its name", async () => {
		const panel = jest.fn();
		const welcome = defineCommand({ ...role, name: "welcome", run: panel });
		const client = createMockClient();

		const bare = typed(welcome, []);
		expect(await refusalFor(bare, welcome, client)).toBeNull();
		await dispatch(bare, welcome, client);
		expect(panel).toHaveBeenCalledTimes(1);
		expect(await refusalFor(typed(welcome, ["nonsense"]), welcome, client)).toContain("`add` or `remove`");
	});

	/** The music and casino gates read the subcommand before the permissions do, and threw there first. */
	it("is refused by the commands the music and casino gates look at too", async () => {
		const refusals = await Promise.all(
			[music, casino].map((command) => refusalFor(typed(command, ["nonsense"]), command)),
		);

		expect(refusals).toEqual([
			"That command needs one of these after its name: `skip` or `system`.",
			"That command needs one of these after its name: `roulette`.",
		]);
	});
});

describe("a subcommand that needs its own permissions", () => {
	const running = (subcommand: string, permissions = 0n) =>
		createMockInteraction({ subcommand, overrides: memberWith(permissions) });

	/** `/music` is open to everybody, so the permission belongs to the one subcommand rather than the command. */
	it("refuses that subcommand to somebody without them, and leaves the others open", async () => {
		expect(await refusalFor(running("system"), music)).toContain("manage guild");
		expect(await refusalFor(running("skip"), music)).toBeNull();
	});

	/** A member could once delete the server's lottery, pot and all, because only the dashboard checked. */
	it("keeps the lottery's setup to those who can manage the server", async () => {
		const open: string[] = [];
		for (const name of ["setup", "freeze", "delete", "info", "enter"]) {
			if ((await refusalFor(running(name), lottery)) === null) open.push(name);
		}

		expect(open).toEqual(["info", "enter"]);
	});

	/** Selling a role hands it out, so Manage Server alone may not choose what the shop sells. */
	it("asks Manage Roles, not Manage Server, of shop-role", async () => {
		expect(await refusalFor(running("shop-role", PermissionFlagsBits.ManageGuild), economy)).toContain("manage roles");
		expect(await refusalFor(running("shop-role", PermissionFlagsBits.ManageRoles), economy)).toBeNull();
	});
});

/** The Add to queue button can be pressed by anybody, so it has to pass what `/play` itself would have to. */
describe("checkMusicControl", () => {
	const guildId = "300000000000000001";
	const plainMember = { roles: ["role-listener"], permissions: "0" };
	const manager = { roles: [], permissions: String(PermissionFlagsBits.ManageGuild) };

	const ask = (member: object, client = createMockClient()) =>
		checkMusicControl(client, { userId: USER_ID, guildId, member: member as never });

	it("lets a member through where music is on and open", async () => {
		await expect(ask(plainMember)).resolves.toBeNull();
	});

	it("refuses while the bot is paused", async () => {
		const client = createMockClient();
		client.paused = true;

		await expect(ask(plainMember, client)).resolves.toMatchObject({ reason: "paused" });
	});

	it("refuses a blacklisted account", async () => {
		findBlacklistEntry.mockResolvedValueOnce({ reason: "spam" });

		expect(refusalText((await ask(plainMember))!)).toMatch(/blocked/);
	});

	it("refuses when /play is switched off in the server", async () => {
		offInGuild.mockResolvedValueOnce(["play"]);

		await expect(ask(plainMember)).resolves.toMatchObject({
			reason: "off_here",
			detail: "The command behind it is /play.",
		});
	});

	it("refuses when the music system is off, for a manager too", async () => {
		musicSettings.mockResolvedValue({ enabled: false, djRoleIds: [] });

		await expect(ask(manager)).resolves.toMatchObject({
			failure: expect.stringMatching(/music system is switched off/) as string,
			detail: "Music is switched off in this server.",
		});
	});

	it("holds a member without a DJ role back, and lets a manager through", async () => {
		musicSettings.mockResolvedValue({ enabled: true, djRoleIds: ["role-dj"] });

		await expect(ask(plainMember)).resolves.toMatchObject({ reason: "music", detail: "They have no DJ role." });
		await expect(ask(manager)).resolves.toBeNull();
		await expect(ask({ roles: ["role-dj"], permissions: "0" })).resolves.toBeNull();
	});
});

describe("the casino's switches", () => {
	const casino = defineCommand({
		name: "casino",
		description: "Games.",
		category: "casino",
		subcommands: [
			{ name: "roulette", description: "Spins.", run: jest.fn() },
			{ name: "info", description: "Lists.", run: jest.fn() },
			{ name: "stats", description: "Counts.", run: jest.fn() },
			{ name: "settings", description: "Settings.", permissions: [PermissionFlagsBits.ManageGuild], run: jest.fn() },
		],
	});
	const closed = { enabled: false, disabledGames: [], minBet: 1, maxBet: null };

	it("lets a game through in a server that has never configured the casino", async () => {
		expect(await refusalFor(createMockInteraction({ subcommand: "roulette" }), casino)).toBeNull();
	});

	it("refuses every game while the casino is closed", async () => {
		casinoSettings.mockResolvedValue(closed);

		expect(await refusalFor(createMockInteraction({ subcommand: "roulette" }), casino)).toMatch(/closed/);
		expect(await refusalFor(createMockInteraction({ subcommand: "info" }), casino)).toMatch(/closed/);
	});

	it("refuses a game switched off on its own, and leaves the rest open", async () => {
		casinoSettings.mockResolvedValue({ ...closed, enabled: true, disabledGames: ["roulette"] });

		expect(await refusalFor(createMockInteraction({ subcommand: "roulette" }), casino)).toMatch(
			/Roulette is switched off/,
		);
		expect(await refusalFor(createMockInteraction({ subcommand: "info" }), casino)).toBeNull();
	});

	/** Closing the casino is about the casino, so every other command in the server stays open. */
	it("leaves every other command open while the casino is closed", async () => {
		casinoSettings.mockResolvedValue(closed);

		expect(await refusalFor(createMockInteraction(), plain)).toBeNull();
	});

	/** Stats only look back at games already played, so a closed casino can still show them. */
	it("lets `/casino stats` through while the casino is closed", async () => {
		casinoSettings.mockResolvedValue(closed);

		expect(await refusalFor(createMockInteraction({ subcommand: "stats" }), casino)).toBeNull();
	});

	/** Closing it has to be reversible from inside Discord, or the server has no way back. */
	it("still lets `/casino settings` through while the casino is closed", async () => {
		casinoSettings.mockResolvedValue(closed);
		const interaction = createMockInteraction({
			subcommand: "settings",
			overrides: memberWith(PermissionsBitField.All),
		});

		expect(await refusalFor(interaction, casino)).toBeNull();
	});

	describe("for a Play again button", () => {
		const who = { userId: USER_ID, guildId: "900000000000000001" };

		it("lets a game through where the casino is open", async () => {
			await expect(checkCasinoPlay(createMockClient(), who, "slots")).resolves.toBeNull();
		});

		it("refuses while the bot is paused, or for a blacklisted account", async () => {
			const client = createMockClient();
			client.paused = true;
			await expect(checkCasinoPlay(client, who, "slots")).resolves.toMatchObject({ reason: "paused" });

			findBlacklistEntry.mockResolvedValueOnce({ reason: "spam" });
			expect(refusalText((await checkCasinoPlay(createMockClient(), who, "slots"))!)).toMatch(/blocked/);
		});

		it("refuses when /casino is switched off in the server", async () => {
			offInGuild.mockResolvedValueOnce(["casino"]);

			await expect(checkCasinoPlay(createMockClient(), who, "slots")).resolves.toMatchObject({ reason: "off_here" });
		});

		it("refuses when the casino or that game is off", async () => {
			casinoSettings.mockResolvedValue(closed);
			await expect(checkCasinoPlay(createMockClient(), who, "slots")).resolves.toMatchObject({
				reason: "casino",
				detail: "The casino is closed in this server.",
			});

			casinoSettings.mockResolvedValue({ ...closed, enabled: true, disabledGames: ["slots"] });
			await expect(checkCasinoPlay(createMockClient(), who, "slots")).resolves.toMatchObject({
				detail: "Slots is switched off in this server.",
			});
		});
	});
});

describe("checkContextMenu", () => {
	const pressing = (member: bigint, bot: bigint) => ({
		user: { id: USER_ID },
		guildId: "400000000000000004",
		memberPermissions: new PermissionsBitField(member),
		appPermissions: new PermissionsBitField(bot),
	});
	const warn = { switchedBy: "warn", permissions: [PermissionFlagsBits.ModerateMembers] };
	const timeout = { ...warn, switchedBy: "mute", botPermissions: [PermissionFlagsBits.ModerateMembers] };

	/** A server can hand a right-click action to anybody in its own settings, so the permission is asked here too. */
	it("asks the person for the action's permissions, and the bot for its own", async () => {
		const client = createMockClient();
		const moderator = PermissionFlagsBits.ModerateMembers;

		await expect(checkContextMenu(client, pressing(0n, moderator), warn)).resolves.toMatchObject({
			failure: expect.stringMatching(/You need.*moderate members/) as string,
			reason: "you_lack",
		});
		await expect(checkContextMenu(client, pressing(moderator, 0n), timeout)).resolves.toMatchObject({
			failure: expect.stringMatching(/I need.*moderate members/) as string,
			reason: "bot_lacks",
		});
		await expect(checkContextMenu(client, pressing(moderator, moderator), timeout)).resolves.toBeNull();
	});

	/** The audit trail is the owner's to read, so what it keeps is in English under the names Discord gives. */
	it("refuses in the reader's own language, and keeps why in English", async () => {
		const french = { ...pressing(0n, 0n), locale: "fr" };

		await expect(checkContextMenu(createMockClient(), french, warn)).resolves.toMatchObject({
			failure: "Il vous faut ces permissions : `Exclure temporairement des membres`",
			detail: "Needs Timeout Members.",
		});
	});

	/** Turning `/warn` off has to take the Warn action with it, or the switch only hides half of the feature. */
	it("is off wherever the command it belongs to is off", async () => {
		offInGuild.mockResolvedValue(["warn"]);

		const refusal = await checkContextMenu(createMockClient(), pressing(PermissionFlagsBits.ModerateMembers, 0n), warn);

		expect(refusal).toMatchObject({ reason: "off_here", detail: "The command behind it is /warn." });
	});
});

describe("refusals in the reader's language", () => {
	beforeEach(() => {
		offInGuild.mockResolvedValue(["ping"]);
	});

	/** Discord already knows which language the reader uses, so a refusal in English to a German reader is a choice. */
	it("refuses a slash command in the reader's own language", async () => {
		const interaction = createMockInteraction({ overrides: { locale: "de" } as never });

		expect(await refusalFor(interaction, plain)).toBe(
			"Dieser Befehl ist auf diesem Server ausgeschaltet. Jeder mit „Server verwalten“ kann ihn wieder einschalten.",
		);
	});

	/** The permission and the wait are filled into the sentence, so they have to be in its language too. */
	it("names the missing permission and the wait in the reader's language", async () => {
		const german = createMockInteraction({
			subcommand: "shop-role",
			overrides: { locale: "de", ...memberWith(PermissionFlagsBits.ManageGuild) } as never,
		});
		const command = { ...plain, cooldown: 90_000 };
		const french = createMockInteraction({ overrides: { locale: "fr" } as never });
		offInGuild.mockResolvedValue([]);
		await refusalFor(french, command);

		expect(await refusalFor(german, economy)).toBe("Dir fehlen diese Berechtigungen: `Rollen verwalten`");
		expect(await refusalFor(french, command)).toMatch(/^Doucement.*1\sminute et 30\ssecondes/);
	});

	it("falls back to the server's language, then to English", async () => {
		const inGerman = createMockInteraction({ overrides: { guild: { preferredLocale: "de", id: "1" } } as never });
		const unknown = createMockInteraction({ overrides: { locale: "pt-BR" } as never });

		expect(await refusalFor(inGerman, plain)).toMatch(/^Dieser Befehl/);
		expect(await refusalFor(unknown, plain)).toMatch(/^That command is switched off/);
	});
});
