import { purgeGuild } from "@database/repositories/guildRepository";
import {
	countIdeas,
	createIdea,
	decideIdea,
	deleteIdea,
	findIdea,
	getIdeaSettings,
	ideaPauseEnds,
	listIdeas,
	saveIdeaSettings,
	takeIdeaNumber,
	voteOnIdea,
} from "@database/repositories/ideaRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const ALICE = "100000000000000001";
const BOB = "100000000000000002";

const NOON = new Date("2026-10-23T12:00:00.000Z");
const MINUTE = 60_000;

function at(minutes: number): Date {
	return new Date(NOON.getTime() + minutes * MINUTE);
}

async function submit(
	pause: { now: Date; until: Date },
	guildId = GUILD,
	text = "A pets channel",
): Promise<{ id: string } | null> {
	return createIdea(
		{
			guildId,
			number: await takeIdeaNumber(guildId),
			channelId: "400000000000000001",
			authorId: ALICE,
			authorName: "alice",
			text,
		},
		pause,
	);
}

/** Posts with a pause that has already run, so a test can post several in a row. */
async function post(guildId = GUILD, text = "A pets channel"): Promise<string> {
	const idea = await submit({ now: NOON, until: NOON }, guildId, text);
	if (idea === null) throw new Error("The idea was held back by the pause.");
	return idea.id;
}

const DECISION = { reason: "Yes", by: BOB, byName: "bob", at: new Date("2026-10-23T12:00:00.000Z") };

describeWithMongo("ideaRepository", () => {
	/** Two ideas posted at once must never share a number, which is what people refer to them by. */
	it("numbers each server's ideas from one, without gaps or repeats", async () => {
		const numbers = await Promise.all(Array.from({ length: 5 }, () => takeIdeaNumber(GUILD)));

		expect(numbers.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
		expect(await takeIdeaNumber(OTHER)).toBe(1);
	});

	it("keeps the board's switch and channel, and the counter, apart", async () => {
		await takeIdeaNumber(GUILD);
		await saveIdeaSettings(GUILD, { enabled: true, channelId: "400000000000000001" }, ALICE);

		expect(await getIdeaSettings(GUILD)).toMatchObject({ enabled: true, channelId: "400000000000000001" });
		expect(await takeIdeaNumber(GUILD)).toBe(2);
	});

	it("counts a vote once, takes it back on a second press, and moves it to the other side", async () => {
		const id = await post();

		expect((await voteOnIdea(GUILD, id, BOB, "up"))?.upVoters).toEqual([BOB]);
		expect((await voteOnIdea(GUILD, id, BOB, "up"))?.upVoters).toEqual([]);

		await voteOnIdea(GUILD, id, BOB, "up");
		const moved = await voteOnIdea(GUILD, id, BOB, "down");
		expect(moved?.upVoters).toEqual([]);
		expect(moved?.downVoters).toEqual([BOB]);
	});

	it("closes voting once an idea is decided, and opens it again when reopened", async () => {
		const id = await post();
		await decideIdea(GUILD, id, { ...DECISION, status: "accepted" });

		expect(await voteOnIdea(GUILD, id, BOB, "up")).toBeNull();

		const reopened = await decideIdea(GUILD, id, { ...DECISION, status: "open" });
		expect(reopened).toMatchObject({ status: "open", reason: "", decidedBy: null });
		expect((await voteOnIdea(GUILD, id, BOB, "up"))?.upVoters).toEqual([BOB]);
	});

	/** An id from one server's post must never reach another server's idea. */
	it("never finds, votes on, decides or deletes another server's idea", async () => {
		const theirs = await post(OTHER);

		expect(await findIdea(GUILD, theirs)).toBeNull();
		expect(await voteOnIdea(GUILD, theirs, BOB, "up")).toBeNull();
		expect(await decideIdea(GUILD, theirs, { ...DECISION, status: "declined" })).toBeNull();
		expect(await deleteIdea(GUILD, theirs)).toBeNull();
		expect((await findIdea(OTHER, theirs))?.status).toBe("open");
	});

	it("answers no for an id that is not one, rather than throwing", async () => {
		expect(await findIdea(GUILD, "$where")).toBeNull();
		expect(await voteOnIdea(GUILD, "nope", BOB, "up")).toBeNull();
	});

	it("lists newest first, by status, and counts each status", async () => {
		const first = await post(GUILD, "first");
		await post(GUILD, "second");
		await decideIdea(GUILD, first, { ...DECISION, status: "declined" });

		const all = await listIdeas(GUILD, "all", { skip: 0, limit: 10 });
		expect(all.items.map((idea) => idea.text)).toEqual(["second", "first"]);
		expect((await listIdeas(GUILD, "declined", { skip: 0, limit: 10 })).total).toBe(1);
		expect(await countIdeas(GUILD)).toEqual({ open: 1, accepted: 0, declined: 1 });
	});

	/** Reading the last idea and then inserting let two sent at the same moment both pass the pause. */
	it("lets only one of a member's ideas sent at once through the pause", async () => {
		const pause = { now: at(0), until: at(1) };

		const sent = await Promise.all([submit(pause), submit(pause), submit(pause)]);

		expect(sent.filter((idea) => idea !== null)).toHaveLength(1);
		expect(await ideaPauseEnds(GUILD, ALICE, at(0))).toEqual(at(1));
		expect(await ideaPauseEnds(GUILD, BOB, at(0))).toBeNull();
		expect(await ideaPauseEnds(OTHER, ALICE, at(0))).toBeNull();
	});

	it("lets a member post again once the pause has run, or once the idea holding it is deleted", async () => {
		expect(await submit({ now: at(0), until: at(1) })).not.toBeNull();
		expect(await submit({ now: at(0.5), until: at(1.5) })).toBeNull();

		const next = await submit({ now: at(1), until: at(2) });
		expect(next).not.toBeNull();

		await deleteIdea(GUILD, next?.id ?? "");
		expect(await ideaPauseEnds(GUILD, ALICE, at(1))).toBeNull();
		expect(await submit({ now: at(1), until: at(2) })).not.toBeNull();
	});

	it("goes when the bot leaves the server", async () => {
		await post();
		await saveIdeaSettings(GUILD, { enabled: true, channelId: "400000000000000001" }, ALICE);
		await post(OTHER);

		await purgeGuild(GUILD);

		expect(await countIdeas(GUILD)).toEqual({ open: 0, accepted: 0, declined: 0 });
		expect(await getIdeaSettings(GUILD)).toBeNull();
		expect((await countIdeas(OTHER)).open).toBe(1);
	});
});
