import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import dm from "@commands/owner/directMessage.command";
import { UserFacingError } from "@core/errors";
import { createMockClient, createMockInteraction, createMockUser } from "@tests/helpers/mocks";

function sending(failure: Error) {
	const user = createMockUser({ send: jest.fn(() => Promise.reject(failure)) });
	return dm.run?.(createMockInteraction({ options: { user, message: "Hello" } }), createMockClient());
}

describe("/dm", () => {
	/** Every failure used to read as closed messages, so a real one was never logged. */
	it("blames closed messages only when Discord says so", async () => {
		const code = RESTJSONErrorCodes.CannotSendMessagesToThisUser;
		const closed = new DiscordAPIError({ message: "Cannot send", code }, code, 403, "POST", "u", {});

		await expect(sending(closed)).rejects.toBeInstanceOf(UserFacingError);
		await expect(sending(new Error("socket hang up"))).rejects.toThrow("socket hang up");
	});
});
