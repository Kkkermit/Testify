import { parseCustomId } from "@core/button";
import { type StoredIdea } from "@database/repositories/ideaRepository";
import { decisionText, ideaPost, ideaSettingsPanel } from "@lib/ideas/ideaPanel.util";
import { type IdeaSettings } from "@testify/shared";
import { buttonsOf, idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";
const IDEA: StoredIdea = {
	id: "6650a1b2c3d4e5f6a7b8c9d0",
	guildId: "900000000000000001",
	number: 12,
	channelId: "400000000000000001",
	messageId: "500000000000000001",
	authorId: "100000000000000002",
	authorName: "alice",
	text: "A pets channel",
	status: "open",
	reason: "",
	decidedBy: null,
	decidedByName: null,
	decidedAt: null,
	upVoters: ["1", "2", "3"],
	downVoters: ["4"],
	createdAt: new Date("2026-10-20T10:00:00.000Z"),
};
const DECIDED: StoredIdea = {
	...IDEA,
	status: "accepted",
	reason: "Starting Friday.",
	decidedBy: "100000000000000003",
	decidedByName: "kate",
	decidedAt: new Date("2026-10-21T10:00:00.000Z"),
};

const actions = (idea: StoredIdea): string[] => idsOf(ideaPost(idea)).map((id) => parseCustomId(id).action);

describe("a posted idea", () => {
	/** It quotes what a member wrote and names its author, in a channel everybody reads. */
	it("pings nobody", () => {
		expect([ideaPost(IDEA).allowedMentions, ideaPost(DECIDED).allowedMentions]).toEqual([{ parse: [] }, { parse: [] }]);
	});

	/** Everybody sees the same post, so no button carries an owner the router would hold presses to. */
	it("carries only the idea's own id in its buttons", () => {
		for (const id of idsOf(ideaPost(IDEA))) expect(parseCustomId(id).args).toEqual([IDEA.id]);
	});

	/** A decided idea keeps its count visible, stops taking votes, and can be flipped or reopened. */
	it("closes voting once decided, offering the other decision and a reopen", () => {
		const buttons = buttonsOf(ideaPost(DECIDED));

		expect(actions(DECIDED)).toEqual(["up", "down", "decline", "reopen"]);
		expect(buttons.slice(0, 2).every((entry) => entry.disabled === true)).toBe(true);
	});

	/** A server named `**VIP**` closed the bold early, and underscores in a name turned it italic. */
	it("shows the server's and the people's names as typed, not as formatting", () => {
		const decided = { ...DECIDED, authorName: "__alice__", decidedByName: "_kate_" };

		expect(decisionText(decided, "**VIP**", null)).toContain("**\\*\\*VIP\\*\\***");
		expect(textOf(ideaPost(decided))).toMatch(/\(\\_\\_alice\\_\\_\)[\s\S]*by \\_kate\\_/);
	});
});

describe("the idea board's settings", () => {
	const settings: IdeaSettings = {
		enabled: false,
		channelId: null,
		canSend: false,
		counts: { open: 2, accepted: 1, declined: 0 },
	};

	it("warns when it cannot post in the chosen channel", () => {
		expect(textOf(ideaSettingsPanel({ ...settings, channelId: "400000000000000001" }, OWNER))).toMatch(
			/I cannot post there/,
		);
	});
});
