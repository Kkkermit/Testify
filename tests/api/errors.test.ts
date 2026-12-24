import { Collection, type Guild, type GuildMember, PermissionsBitField } from "discord.js";
import { asProblem } from "@api/errors";
import { UserFacingError } from "@core/errors";

describe("asProblem", () => {
	/** Discord draws a mention of a hidden channel without its name, and the web may say no more than that. */
	it("names a channel in a refusal only to somebody who can see it", () => {
		const reader = {} as GuildMember;
		const channel = (name: string, visible: boolean) => ({
			name,
			permissionsFor: () => new PermissionsBitField(visible ? PermissionsBitField.Flags.ViewChannel : 0n),
		});
		const guild = {
			channels: {
				cache: new Collection([
					["1", channel("general", true)],
					["2", channel("staff-secret", false)],
				] as const),
			},
		} as unknown as Guild;

		const { message } = asProblem(new UserFacingError("Not in <#1>, nor <#2>, nor <#3>."), guild, reader);

		expect(message).toBe("Not in #general, nor a channel you cannot see, nor <#3>.");
	});

	/** The page shows a message as it comes, so a permission arrived wearing the backticks Discord would have drawn. */
	it("takes off the bold and code marks only Discord would draw", () => {
		const { message } = asProblem(new UserFacingError("I need `send messages`. Use **`/setup`** or **Reset**, 2 * 3."));

		expect(message).toBe("I need send messages. Use /setup or Reset, 2 * 3.");
	});
});
