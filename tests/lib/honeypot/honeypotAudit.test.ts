import { Collection } from "discord.js";
import { type Caught, honeypotCaught } from "@lib/honeypot/honeypotAudit.util";
import { auditPost } from "@lib/moderation/auditPost.util";
import { buttonsOf, textOf } from "@tests/helpers/containers";
import { createMockMessage, createMockUser } from "@tests/helpers/mocks";

const TRAP = "400000000000000001";
const SCREEN = "https://testify.example.com/guilds/1/honeypot";

const caught: Caught = { reason: "", noted: true, invited: true, lifted: true, cleanupHours: 24 };

function drawn(content: string, more: Partial<Caught> = {}): ReturnType<typeof auditPost> {
	const files = new Collection([["1", { name: "free_nitro.png" }]]);
	const author = createMockUser({ username: "mal_lory" });
	const message = createMockMessage({
		content,
		overrides: { author, channelId: TRAP, attachments: files, stickers: new Collection() } as never,
	});
	return auditPost(honeypotCaught(message as never, { ...caught, ...more }), { at: 0, act: null, screenUrl: SCREEN });
}

describe("the audit log's post about a catch", () => {
	it("says who, what they posted and where, what was deleted, and that they can come back", () => {
		const post = drawn("**Free nitro** @everyone");
		const text = textOf(post);

		expect(text).toContain("(mal\\_lory)");
		expect(text).toContain(`Posted in:** <#${TRAP}>`);
		expect(text).toContain("lifted straight away");
		expect(text).toContain("Everything they posted in this server in the last 24 hours");
		expect(text).toContain("Sent, with an invite back that works once");
		expect(text).toContain("free\\_nitro.png");
		expect(text).toContain("> \\*\\*Free nitro\\*\\* @everyone");
		expect(post).toMatchObject({ allowedMentions: { parse: [] } });
	});

	it("has the buttons for somebody who has left, one to unban them while they are banned, and the screen", () => {
		const labels = (more?: Partial<Caught>) => buttonsOf(drawn("hi", more)).map(({ label }) => label);

		expect(labels()).toEqual(["Member info", "Cases", "Open in the dashboard"]);
		expect(labels({ lifted: false })).toEqual(["Member info", "Cases", "Unban", "Open in the dashboard"]);
	});

	it("says so when they got no invite, or no note at all, or the ban is still on them", () => {
		expect(textOf(drawn("hi", { invited: false }))).toContain("Sent without an invite");
		expect(textOf(drawn("hi", { invited: false, noted: false }))).toContain("Not sent, as I cannot message them");
		expect(textOf(drawn("hi", { lifted: false }))).toContain("Discord would not lift it");
	});
});
