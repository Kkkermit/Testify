import { type GuildMember, type User } from "discord.js";
import { bannerEmbed, userInfoEmbed } from "@lib/info/userCards.util";
import { createMockMember, createMockRole, createMockUser, mockCollection } from "@tests/helpers/mocks";

const user = (overrides: Record<string, unknown> = {}): User =>
	createMockUser({
		displayName: "Alice",
		createdAt: new Date(1_700_000_000_000),
		...overrides,
	});

describe("bannerEmbed", () => {
	it("shows the banner when the user has one", async () => {
		const target = user({
			fetch: jest.fn(() => Promise.resolve({ bannerURL: () => "https://cdn.discord/banner.png" })),
		});

		const data = (await bannerEmbed(target)).toJSON();
		expect(data.image?.url).toBe("https://cdn.discord/banner.png");
	});

	/** `bannerURL()` needs a force-fetched user, or it is always null. */
	it("force-fetches, because a cached user carries no banner", async () => {
		const fetch = jest.fn(() => Promise.resolve({ bannerURL: () => null }));
		await bannerEmbed(user({ fetch }));

		expect(fetch).toHaveBeenCalledWith(true);
	});
});

describe("userInfoEmbed", () => {
	const GUILD = "900000000000000009";
	const everyone = createMockRole({ id: GUILD, name: "@everyone", position: 0 });

	function memberWith(
		roles: ReturnType<typeof createMockRole>[],
		overrides: Record<string, unknown> = {},
	): GuildMember {
		return createMockMember({
			guild: { id: GUILD },
			joinedAt: new Date(1_700_000_100_000),
			nickname: null,
			premiumSince: null,
			roles: {
				highest: roles.at(-1) ?? everyone,
				cache: mockCollection([everyone, ...roles].map((role) => [role.id, role])),
			},
			...overrides,
		} as never);
	}

	const cardOf = (member: GuildMember | null) => userInfoEmbed(user(), member).toJSON();

	it("shows a nickname as text, never as the link it spells", () => {
		const { description } = cardOf(memberWith([], { nickname: "[Free Nitro](https://phish.example)" }));

		expect(description).toContain("**Nickname:** `[Free Nitro](https://phish.example)`");
	});

	it("leaves out what there is nothing to say about", () => {
		const { description } = cardOf(memberWith([]));

		expect(description).toMatch(/Account made[^]*Joined/);
		expect(description).not.toMatch(/Nickname|Boosting|Timed out|Bot|None/);
		expect(cardOf(null)).not.toHaveProperty("fields.0");
	});

	/** The @everyone role is told by the server's own id, so a role somebody named "@everyone" still counts. */
	it("leaves out the @everyone role by its id, and copes with a join date Discord did not return", () => {
		const named = Object.assign(createMockRole({ id: "2", name: "@everyone", position: 3 }), {
			toString: () => "<@&2>",
		});
		const card = cardOf(memberWith([named], { joinedAt: null }));

		expect(card.description).toContain("**Joined:** Unknown");
		expect(card.fields).toMatchObject([{ name: "Roles (1)", value: "<@&2>" }]);
		expect(cardOf(memberWith([])).fields).toMatchObject([{ name: "Roles (0)", value: "None" }]);
	});

	/** Discord rejects a field value over 1024 characters, so the list has to stop, and says how many it left out. */
	it("caps the role list at twenty", () => {
		const roles = Array.from({ length: 40 }, (_unused, index) =>
			createMockRole({ id: String(index), name: `Role${String(index)}`, position: index + 1 }),
		);

		const value = cardOf(memberWith(roles)).fields?.[0]?.value ?? "";
		expect(value.match(/<@&/g)).toHaveLength(20);
		expect(value).toMatch(/and 20 more$/);
	});
});
