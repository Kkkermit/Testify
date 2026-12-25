import { AuditLogEvent, PermissionFlagsBits } from "discord.js";
import { type AuditAct } from "@lib/moderation/auditActs.util";
import { memberBanned, memberChange, memberJoined, memberLeft, voiceChange } from "@lib/moderation/auditMembers.util";
import { type AuditEntry, auditPost } from "@lib/moderation/auditPost.util";
import { textOf } from "@tests/helpers/containers";
import { createMockUser } from "@tests/helpers/mocks";
import { fakeGuild, fakeMember } from "@tests/helpers/roles";

const DAY_MS = 86_400_000;
/** A snowflake made at 2022-07-22T11:22:59Z. */
const ID = "1000000000000000003";
const MADE = 1_658_488_979_000;

const client = { users: { cache: new Map() } };
const guild = Object.assign(
	fakeGuild([
		{ id: "a", position: 1, permissions: [PermissionFlagsBits.KickMembers] },
		{ id: "b", position: 2 },
	]),
	{ memberCount: 41 },
);

function member(held: string[] = [], more: Record<string, unknown> = {}): never {
	const user = createMockUser({ id: ID });
	const base = {
		client,
		user,
		nickname: null,
		premiumSince: null,
		communicationDisabledUntilTimestamp: null,
		partial: false,
	};
	return { ...fakeMember(guild, ID, held).member, ...base, ...more } as never;
}

const act = (action: AuditLogEvent, changes: AuditAct["changes"] = {}): AuditAct => ({
	action,
	targetId: ID,
	by: { id: "2", name: "mandy" },
	reason: "ads",
	channelId: null,
	rule: null,
	changes,
});

const drawn = (entry: AuditEntry | null, known: AuditAct | null = null): string =>
	entry === null ? "" : textOf(auditPost(entry, { at: 0, act: known, screenUrl: null }));

describe("joining and leaving", () => {
	it("says how old the account is, which number they are and whose invite they used", () => {
		const using = { code: "abc", vanity: false, inviterId: "9" };
		const old = drawn(memberJoined(member(), 1_234, using, MADE + 400 * DAY_MS));

		expect(old).toContain("Member number:** 1,234");
		expect(old).toContain("`abc`, made by <@9>");
		expect(old).not.toContain("new account");
		expect(drawn(memberJoined(member(), 2, null, MADE + DAY_MS))).toContain("a new account");
	});

	it("says how long they were here and with which roles, and calls a kick or a ban what it was", () => {
		const gone = memberLeft(member(["a", "b"], { joinedTimestamp: MADE }), MADE + 40 * DAY_MS);

		expect(drawn(gone)).toMatch(/Member left[^]*here for 40 days[^]*<@&b>, <@&a>/);
		expect(drawn(gone, act(AuditLogEvent.MemberKick))).toMatch(/Member kicked[^]*\[@mandy]\(.*\/users\/2\)[^]*ads/);
		expect(drawn(gone, act(AuditLogEvent.MemberBanAdd))).toContain("Member removed by a ban");
	});
});

/** Discord announces a ban without its reason, so until its audit entry says there was none, nobody knows. */
it("says a ban had no reason only once that is known", () => {
	const ban = (reason?: string | null): AuditEntry =>
		memberBanned({ user: createMockUser({ id: ID }), ...(reason === undefined ? {} : { reason }) } as never);
	const unexplained = { ...act(AuditLogEvent.MemberBanAdd), reason: null };

	expect(drawn(ban())).not.toContain("Reason");
	expect(drawn(ban(), unexplained)).toContain("Reason:** None given");
	expect(drawn(ban(null))).toContain("Reason:** None given");
	expect(drawn(ban("raid"))).toContain("Reason:** raid");
});

describe("a member changing", () => {
	it("is named after the one thing that changed", () => {
		const until = Date.now() + DAY_MS;

		expect(memberChange(member(), member())).toBeNull();
		expect(memberChange(member(), member(["a"]))?.title).toBe("Roles changed");
		expect(memberChange(member(), member([], { nickname: "Al" }))?.title).toBe("Nickname changed");
		expect(memberChange(member(), member([], { communicationDisabledUntilTimestamp: until }))?.title).toBe(
			"Member timed out",
		);
		expect(memberChange(member(), member(["a"], { nickname: "Al" }))?.title).toBe("Member updated");
	});

	it("does not call a timeout that ran out one somebody lifted", () => {
		const timedOut = (until: number): never => member([], { communicationDisabledUntilTimestamp: until });

		expect(memberChange(timedOut(Date.now() - 1), member())).toBeNull();
		expect(memberChange(timedOut(Date.now() + DAY_MS), member())?.title).toBe("Timeout lifted");
	});

	it("is read from Discord's own entry when the bot had not seen them before", () => {
		const unseen = memberChange(member([], { partial: true }), member(["a"], { nickname: "Al" }));

		const told = drawn(unseen, act(AuditLogEvent.MemberUpdate, { nick: { old: "Bob", new: "Al" } }));
		expect(told).toMatch(/Nickname changed[^]*`Bob` → `Al`/);
		expect(unseen?.source?.changed).toMatchObject({ nick: "Al", $add: ["a"], $remove: [guild.id, "b"] });
	});
});

/** Discord sends the same event for a new avatar, and writes no entry for that or for a boost. */
it("waits to be told what changed about somebody it had not seen, unless they have just boosted", () => {
	const change = (premiumSinceTimestamp: number | null): AuditEntry | null =>
		memberChange(member([], { partial: true }), member([], { premiumSinceTimestamp }));

	expect(change(null)?.needsAct).toBe(true);
	expect(change(Date.now() - DAY_MS)?.needsAct).toBe(true);
	expect(change(Date.now())).toMatchObject({ title: "Boost changed" });
	expect(change(Date.now())?.needsAct).toBeUndefined();
});

it("reports a move between voice channels, and not a mute", () => {
	const state = (channelId: string | null): never =>
		({ client, id: ID, channelId, member: null, channel: null, guild }) as never;

	expect(voiceChange(state("1"), state("1"))).toBeNull();
	expect(drawn(voiceChange(state("1"), state("2")))).toContain("<#1> → <#2>");
	expect(voiceChange(state("1"), state(null))?.title).toBe("Left voice");
});
