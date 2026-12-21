import { parseCustomId } from "@core/button";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { nextTone, noticeBoard, noticeEditor, noticeHint } from "@lib/notices/noticePanel.util";
import { NOTICE_ACK_ID, NOTICE_PANEL_ID } from "@lib/notices/notices.constants";
import { type FeedNotice, NOTICE_LIMITS, NOTICE_TONES, type NoticeTone } from "@testify/shared";
import { buttonsOf, idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";
const BEFORE_ANY = new Date("2026-10-31T09:00:00.000Z");

function notice(index: number, overrides: Partial<FeedNotice> = {}): FeedNotice {
	return {
		id: String(index).padStart(24, "a"),
		title: `Notice ${String(index)}`,
		body: "Music is down for now.",
		tone: "problem",
		publishedAt: "2026-10-31T10:00:00.000Z",
		endsAt: null,
		updatedAt: "2026-10-31T10:00:00.000Z",
		ackCount: 0,
		acknowledged: false,
		...overrides,
	};
}

/** Every component in the tree, the container itself included, which is what Discord's 40 counts. */
function componentCount(value: unknown): number {
	if (typeof value !== "object" || value === null) return 0;
	const node = value as { type?: number; components?: unknown[]; accessory?: unknown };
	const own = typeof node.type === "number" ? 1 : 0;
	const children = (node.components ?? []).reduce<number>((total, child) => total + componentCount(child), 0);
	return own + children + componentCount(node.accessory);
}

const countOf = (panel: ContainerMessage): number => componentCount(panel.components[0]?.toJSON());

const thumbsOf = (panel: ContainerMessage): Record<string, unknown>[] =>
	buttonsOf(panel).filter((entry) => parseCustomId(String(entry["custom_id"])).id === NOTICE_ACK_ID);

describe("noticeBoard", () => {
	/** Anybody else may only give a thumbs up, since every other control here speaks for the bot. */
	it("gives everybody but an owner nothing to press but a thumbs up on each one", () => {
		const board = noticeBoard([notice(1), notice(2)], null);

		expect(idsOf(board)).toEqual([`${NOTICE_ACK_ID}:give:${notice(1).id}`, `${NOTICE_ACK_ID}:give:${notice(2).id}`]);
		expect(textOf(board)).toContain("Music is down for now.");
	});

	it("gives an owner a picker and a post button per kind, each carrying their id last", () => {
		const ids = idsOf(noticeBoard([notice(1)], OWNER)).filter((id) => parseCustomId(id).id === NOTICE_PANEL_ID);

		expect(ids.map((id) => parseCustomId(id).action).sort()).toEqual(["new", "new", "new", "open"]);
		for (const id of ids) expect(parseCustomId(id).args.at(-1)).toBe(OWNER);
	});

	/** Pressing it draws the board again, and an owner's board has to come back with the owner's controls on it. */
	it("puts the owner in the thumbs up on an owner's board, and nobody in it on anybody else's", () => {
		const [onOwners] = idsOf(noticeBoard([notice(1)], OWNER));
		const [onReaders] = idsOf(noticeBoard([notice(1)], null));

		expect(parseCustomId(onOwners ?? "")).toEqual({ id: NOTICE_ACK_ID, action: "give", args: [notice(1).id, OWNER] });
		expect(parseCustomId(onReaders ?? "")).toEqual({ id: NOTICE_ACK_ID, action: "give", args: [notice(1).id] });
	});

	it("stops an owner posting past the cap", () => {
		const full = Array.from({ length: NOTICE_LIMITS.maxActive }, (_, index) => notice(index));
		const controls = buttonsOf(noticeBoard(full, OWNER)).filter(
			(entry) => parseCustomId(String(entry["custom_id"])).id === NOTICE_PANEL_ID,
		);

		expect(controls.length).toBeGreaterThan(0);
		expect(controls.every((entry) => entry["disabled"] === true)).toBe(true);
	});

	/** Discord refuses a Components V2 message past 4,000 characters or 40 components, and the panel shows every one whole. */
	it("stays inside Discord's limits with every notification up at its longest", () => {
		const longest = Array.from({ length: NOTICE_LIMITS.maxActive }, (_, index) =>
			notice(index, {
				title: "T".repeat(NOTICE_LIMITS.maxTitle),
				body: "B".repeat(NOTICE_LIMITS.maxBody),
				updatedAt: "2026-10-31T12:00:00.000Z",
				endsAt: "2026-11-30T12:00:00.000Z",
				ackCount: 1_234_567,
				acknowledged: index % 2 === 0,
			}),
		);
		const board = noticeBoard(
			longest,
			OWNER,
			"Removed. Nobody sees it any more.",
			new Date("2026-11-01T12:00:00.000Z"),
		);

		expect(thumbsOf(board)).toHaveLength(NOTICE_LIMITS.maxActive);
		expect(textOf(board).length).toBeLessThanOrEqual(4_000);
		expect(countOf(board)).toBeLessThanOrEqual(40);
	});

	it("counts the thumbs up on each, and shows the reader the ones they gave as given", () => {
		const board = noticeBoard(
			[notice(1), notice(2, { ackCount: 1_234 }), notice(3, { ackCount: 3, acknowledged: true })],
			null,
		);

		expect(thumbsOf(board).map((entry) => [entry["label"], entry["disabled"]])).toEqual([
			["Thumbs up", false],
			["Thumbs up · 1,234", false],
			["You gave a thumbs up · 3", true],
		]);
	});

	/** Nobody is told about one before it goes up, so nobody can give it a thumbs up either. */
	it("gives one still waiting to go up no thumbs up", () => {
		const board = noticeBoard(
			[notice(1), notice(2, { publishedAt: "2026-11-01T09:00:00.000Z" })],
			OWNER,
			undefined,
			new Date("2026-10-31T12:00:00.000Z"),
		);

		expect(thumbsOf(board).map((entry) => parseCustomId(String(entry["custom_id"])).args[0])).toEqual([notice(1).id]);
		expect(thumbsOf(noticeBoard([notice(1)], OWNER, undefined, BEFORE_ANY))).toEqual([]);
	});

	/** An owner's words may mention anybody, and the panel must not ping them for it. */
	it("pings nobody whatever the text says", () => {
		expect(noticeBoard([notice(1, { body: "@everyone <@&300000000000000001>" })], null).allowedMentions).toEqual({
			parse: [],
		});
	});

	it("says an edit only when it came well after the post", () => {
		expect(textOf(noticeBoard([notice(1)], null))).not.toContain("edited");
		expect(textOf(noticeBoard([notice(1, { updatedAt: "2026-10-31T11:00:00.000Z" })], null))).toContain("edited");
	});
});

describe("noticeEditor", () => {
	it("asks before removing", () => {
		const actions = (confirmingRemove: boolean) =>
			idsOf(noticeEditor({ notice: notice(1), confirmingRemove }, OWNER)).map((id) => parseCustomId(id).action);

		expect(actions(false)).not.toContain("remove-yes");
		expect(actions(true)).toEqual(expect.arrayContaining(["remove-yes", "remove-no"]));
	});

	/** Only the owners see who gave one, and a name is somebody's own text, so it cannot draw a link under the bot's name. */
	it("tells an owner who gave a thumbs up, by name or by id, and how many more", () => {
		const text = textOf(
			noticeEditor(
				{
					notice: notice(1),
					acks: {
						ackCount: 30,
						ackedBy: [
							{ id: "100000000000000002", name: "[click](https://example.com)" },
							{ id: "100000000000000003", name: null },
						],
					},
				},
				OWNER,
			),
		);

		expect(text).toContain("👍 Thumbs up · 30");
		expect(text).toContain("\\[click](https://example.com), `100000000000000003` and 28 more");
		expect(textOf(noticeEditor({ notice: notice(1), acks: { ackCount: 0, ackedBy: [] } }, OWNER))).toContain(
			"Nobody yet.",
		);
	});

	it("leaves the thumbs up off one still waiting to go up", () => {
		const waiting = notice(1, { publishedAt: "2026-11-01T09:00:00.000Z" });
		const text = textOf(
			noticeEditor(
				{ notice: waiting, acks: { ackCount: 0, ackedBy: [] } },
				OWNER,
				new Date("2026-10-31T12:00:00.000Z"),
			),
		);

		expect(text).not.toContain("Thumbs up");
	});
});

describe("nextTone", () => {
	it("walks every kind and comes back round", () => {
		let tone: NoticeTone = NOTICE_TONES[0];
		const seen = new Set<string>();
		for (const _ of NOTICE_TONES) {
			seen.add(tone);
			tone = nextTone(tone);
		}

		expect(seen.size).toBe(NOTICE_TONES.length);
		expect(tone).toBe(NOTICE_TONES[0]);
	});
});

describe("noticeHint", () => {
	it("counts what is new and names the command that reads it", () => {
		expect(noticeHint(1, "/bot-notifications").data.description).toMatch(
			/is 1 new notification .* `\/bot-notifications` to read it\./,
		);
		expect(noticeHint(3, "t?bot-notifications").data.description).toMatch(/are 3 new notifications .* read them\./);
	});
});

describe("a notification with a time", () => {
	const NOW = new Date("2026-10-31T12:00:00.000Z");
	const waiting = notice(1, { publishedAt: "2026-11-01T09:00:00.000Z", endsAt: "2026-11-02T09:00:00.000Z" });
	const actionsOf = (panel: ReturnType<typeof noticeEditor>): string[] =>
		idsOf(panel).map((id) => parseCustomId(id).action);

	it("says when one goes up and comes down", () => {
		const text = textOf(noticeBoard([waiting, notice(2)], OWNER, undefined, NOW));

		expect(text).toContain("⏳ goes up <t:1793523600:R> · comes down <t:1793610000:R>");
		expect(text).toContain("posted <t:1793440800:R>");
	});

	/** Tell everybody again on one that is not up yet would mean nothing, so it is offered as Post now instead. */
	it("lets one still waiting be moved or posted now, and one already up only have its end changed", () => {
		const waitingEditor = noticeEditor({ notice: waiting }, OWNER, NOW);
		const liveEditor = noticeEditor({ notice: notice(2) }, OWNER, NOW);

		expect(actionsOf(waitingEditor)).toEqual(expect.arrayContaining(["start", "end", "again"]));
		expect(buttonsOf(waitingEditor).map((entry) => entry["label"])).toContain("Post now");
		expect(actionsOf(liveEditor)).toContain("end");
		expect(actionsOf(liveEditor)).not.toContain("start");
		expect(textOf(liveEditor)).toContain("When it is removed");
	});
});
