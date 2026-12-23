import { PermissionsBitField } from "discord.js";
import music from "@buttons/music";
import { createMockClient, mockCollection, USER_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/musicSettingsRepository", () => ({
	getMusicSettings: jest.fn(() => Promise.resolve({ enabled: true, djRoleIds: ["700000000000000001"] })),
}));

/** A panel stays in the channel for days, so its owner went on driving the player after losing the DJ role. */
it("refuses a panel's owner who no longer holds a DJ role", async () => {
	const press = (roleIds: string[]): Promise<void> => {
		const member = {
			roles: { cache: mockCollection(roleIds.map((id) => [id, { id }])) },
			permissions: new PermissionsBitField(),
		};
		const interaction = {
			guild: { id: "900000000000000001" },
			user: { id: USER_ID },
			member,
			isButton: () => true,
			inCachedGuild: () => true,
		};
		return Promise.resolve(
			music.run(interaction as never, { client: createMockClient(), action: "skip", args: [USER_ID] }),
		);
	};

	await expect(press([])).rejects.toThrow(/DJ role/);
	await expect(press(["700000000000000001"])).rejects.toThrow(/Nothing is playing/);
});
