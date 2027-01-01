import { DiscordAPIError } from "discord.js";
import { refusesDirectMessages } from "@lib/discord/directMessages.util";

const answered = (code: number): DiscordAPIError =>
	new DiscordAPIError({ code, message: "Refused" }, code, 403, "POST", "https://discord.com/api", {});

describe("refusesDirectMessages", () => {
	/** 50278 came later than 50007, and was written to the log as a failure of the bot's. */
	it("knows both of Discord's answers, and nothing else", () => {
		expect([50007, 50278].map((code) => refusesDirectMessages(answered(code)))).toEqual([true, true]);
		expect(refusesDirectMessages(answered(50013))).toBe(false);
		expect(refusesDirectMessages(new Error("Cannot send messages to this user"))).toBe(false);
	});
});
