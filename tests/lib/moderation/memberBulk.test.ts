import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { actOnEach } from "@lib/moderation/memberBulk.util";

const { UnknownMember } = RESTJSONErrorCodes;
const GONE = "100000000000000001";
const UNANSWERED = "100000000000000002";

/** While Discord was failing, everybody picked was reported as having left the server. */
it("says somebody has left only when Discord does", async () => {
	const gone = new DiscordAPIError({ code: UnknownMember, message: "" }, UnknownMember, 404, "GET", "", {});
	const fetch = ({ user }: { user: string }) => Promise.reject(user === GONE ? gone : new Error("aborted"));
	const guild = { members: { fetch } };
	const actor = { readerId: "1", moderator: null, botId: "2" };

	const outcomes = await actOnEach(guild as never, [GONE, UNANSWERED], actor, true, jest.fn());

	expect(outcomes.map(({ skipped }) => skipped)).toEqual(["left", "failed"]);
});
