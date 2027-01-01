import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { type Guild, type VoiceBasedChannel } from "discord.js";
import { UserFacingError } from "@core/errors";
import { UNITY_VOLUME } from "@lib/music/music.constants";
import { type MusicBinaries, type Track } from "@lib/music/music.types";
import {
	destroyAllSessions,
	findSession,
	MusicSession,
	PANEL_REFRESH_MS,
	type SessionEvent,
	sessionFor,
} from "@lib/music/musicSession.util";
import type * as Source from "@lib/music/musicSource.util";

/** A stand-in player, so the idle wiring can be driven without a voice connection. */
class FakePlayer extends EventEmitter {
	state: { status: string } = { status: "idle" };
	play = jest.fn(() => {
		this.state = { status: "playing" };
	});
	stop = jest.fn(() => {
		this.state = { status: "idle" };
		return true;
	});
	pause = jest.fn(() => {
		this.state = { status: "paused" };
		return true;
	});
	unpause = jest.fn(() => {
		this.state = { status: "playing" };
		return true;
	});
	/** Drives what the real player emits when a track ends, however it ended. */
	async goIdle(): Promise<void> {
		this.state = { status: "idle" };
		this.emit("idle");
		await new Promise((resolve) => setImmediate(resolve));
	}
}

/** A connection that only changes state when a test says so. */
class FakeConnection extends EventEmitter {
	joinConfig = { channelId: "chan" };
	state = { status: "ready" };
	subscribe = jest.fn();
	destroy = jest.fn(() => this.become("destroyed"));
	become(status: string): void {
		const before = this.state;
		this.state = { status };
		this.emit("stateChange", before, this.state);
		this.emit(status);
	}
}

let player: FakePlayer;
let connection: FakeConnection;
let resource: { playbackDuration: number };

jest.mock("@discordjs/voice", () => ({
	AudioPlayerStatus: { Idle: "idle", Playing: "playing", Paused: "paused" },
	VoiceConnectionStatus: {
		Ready: "ready",
		Disconnected: "disconnected",
		Signalling: "signalling",
		Connecting: "connecting",
		Destroyed: "destroyed",
	},
	StreamType: { WebmOpus: "webm/opus", OggOpus: "ogg/opus", Arbitrary: "arbitrary" },
	NoSubscriberBehavior: { Pause: "pause" },
	createAudioPlayer: () => player,
	createAudioResource: () => resource,
	joinVoiceChannel: () => connection,
	entersState: jest.fn(() => Promise.resolve(undefined)),
}));

jest.mock("@lib/canvas/musicCard.util", () => ({
	MUSIC_CARD_NAME: "now-playing.jpg",
	fetchArtwork: jest.fn(() => Promise.resolve(null)),
	renderMusicCard: jest.fn(() => Promise.resolve(Buffer.from("card"))),
}));

jest.mock("@lib/music/musicSource.util", () => ({
	describeTrack: jest.fn(),
	openStream: jest.fn(),
	forgetDescription: jest.fn(),
	withDetails: jest.requireActual<typeof Source>("@lib/music/musicSource.util").withDetails,
}));

const DESCRIBED = {
	formats: [{ format_id: "251", acodec: "opus", vcodec: "none", ext: "webm", protocol: "https", abr: 160 }],
};

const LOGGER = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn(), trace: jest.fn() };
const BINARIES: MusicBinaries = { ytDlp: "/bin/yt-dlp", ffmpeg: null };
/** Only a host with FFmpeg can re-encode, which is what every level and seek below depends on. */
const WITH_FFMPEG: MusicBinaries = { ytDlp: "/bin/yt-dlp", ffmpeg: "/bin/ffmpeg" };

function track(title: string, durationMs: number | null = 180_000): Track {
	return {
		url: `https://youtu.be/${title}`,
		title,
		author: null,
		durationMs,
		thumbnail: null,
		source: "youtube",
		requestedBy: "100000000000000001",
	};
}

function sessionWith(titles: string[], binaries = BINARIES): { session: MusicSession; events: SessionEvent[] } {
	const session = new MusicSession("guild-1", binaries, LOGGER as never);
	session.queue = { tracks: titles.map((title) => track(title)), index: 0, loop: "off" };

	const events: SessionEvent[] = [];
	session.on((event) => events.push(event));

	return { session, events };
}

beforeEach(() => {
	player = new FakePlayer();
	connection = new FakeConnection();
	resource = { playbackDuration: 0 };
	jest.clearAllMocks();

	// `clearAllMocks` forgets the calls and keeps the implementation, so one test's stub would otherwise leak into the next.
	const { describeTrack, openStream } = jest.requireMock("@lib/music/musicSource.util");
	describeTrack.mockImplementation(() => Promise.resolve(DESCRIBED));
	openStream.mockImplementation(() => ({
		stream: Readable.from([Buffer.from("x")]),
		plan: { formatId: "251", shape: "webm-opus" },
		close: jest.fn(),
	}));
});

afterEach(() => {
	destroyAllSessions();
});

describe("a queue that runs out", () => {
	/** A finished queue that still pointed at its last song made the next /play queue behind it instead of playing. */
	it("stops pointing at the song that finished", async () => {
		const { session } = sessionWith(["only"]);
		await session.play(0);

		resource.playbackDuration = 180_000;
		await player.goIdle();

		expect(session.queue.index).toBe(1);
		expect(session.active).toBe(false);
	});

	it("can go back to the song that finished", async () => {
		const { session } = sessionWith(["a", "b"]);
		await session.play(1);

		resource.playbackDuration = 180_000;
		await player.goIdle();
		session.previous();
		await new Promise((resolve) => setImmediate(resolve));

		expect(session.queue.index).toBe(1);
		expect(player.play).toHaveBeenCalledTimes(2);
	});
});

describe("a track that comes apart", () => {
	it("is retried rather than skipped", async () => {
		const { session, events } = sessionWith(["a", "b"]);
		await session.play(0);

		resource.playbackDuration = 20_000;
		await player.goIdle();

		expect(session.queue.index).toBe(0);
		expect(events).toContainEqual(expect.objectContaining({ kind: "retrying", attempt: 1 }));
	});

	it("is given up on eventually, so the queue is never stuck on one song", async () => {
		const { session } = sessionWith(["a", "b"]);
		await session.play(0);

		resource.playbackDuration = 20_000;
		for (let attempt = 0; attempt < 4; attempt++) await player.goIdle();

		expect(session.queue.index).toBe(1);
	});

	it("carries on from where it stopped, and calls it broken only when much of it is missing", async () => {
		const { openStream } = jest.requireMock("@lib/music/musicSource.util");
		const failures: number[] = [];
		for (const stoppedAt of [20_000, 170_000]) {
			const { session, events } = sessionWith(["a", "b"], WITH_FFMPEG);
			await session.play(0);

			resource.playbackDuration = stoppedAt;
			const idle = player.goIdle();
			resource = { playbackDuration: 0 };
			await idle;
			expect(openStream.mock.calls.at(-1)?.[3]).toMatchObject({ seekMs: stoppedAt });

			await player.goIdle();
			expect(session.queue.index).toBe(1);
			failures.push(events.filter((event) => event.kind === "failed").length);
			session.destroy();
		}

		expect(failures).toEqual([1, 0]);
	});

	it("is given up on with its reason when it has no length and never plays", async () => {
		const { session, events } = sessionWith([]);
		session.queue = { tracks: [track("broadcast", null)], index: 0, loop: "track" };
		await session.play(0);

		for (let idle = 0; idle < 60 && session.active; idle++) await player.goIdle();

		expect(events.at(-1)?.kind).toBe("queue-ended");
		expect(session.notice()).toContain("Skipped **broadcast**");
	});
});

describe("the voice connection", () => {
	const guild = { id: "guild-1" } as Guild;
	const room = { id: "chan", guild } as VoiceBasedChannel;

	async function connected(): Promise<MusicSession> {
		const session = sessionFor(guild, BINARIES, LOGGER as never);
		await session.connect(room);
		return session;
	}

	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it("ends the session when it is lost and never comes back, but not for a blip", async () => {
		await connected();

		connection.become("signalling");
		connection.become("ready");
		jest.advanceTimersByTime(60_000);
		expect(findSession("guild-1")).not.toBeNull();

		connection.become("signalling");
		jest.advanceTimersByTime(60_000);
		expect(findSession("guild-1")).toBeNull();
	});

	it("ends the session when discord.js destroys it, without destroying it twice", async () => {
		await connected();
		connection.become("destroyed");

		expect(findSession("guild-1")).toBeNull();
		expect(connection.destroy).not.toHaveBeenCalled();
	});

	it("says so when a channel cannot be joined, and leaves no session behind", async () => {
		const { entersState } = jest.requireMock("@discordjs/voice");
		entersState.mockRejectedValueOnce(new Error("The operation was aborted"));

		await expect(connected()).rejects.toThrow(UserFacingError);
		expect(findSession("guild-1")).toBeNull();
	});

	it("leaves a channel everybody left, unless somebody comes back in time", async () => {
		const session = await connected();

		session.setListened(false);
		jest.advanceTimersByTime(60_000);
		session.setListened(true);
		jest.advanceTimersByTime(600_000);
		expect(findSession("guild-1")).toBe(session);

		session.setListened(false);
		jest.advanceTimersByTime(120_000);
		expect(findSession("guild-1")).toBeNull();
	});
});

describe("skipping", () => {
	/** A half-played track that somebody skipped must not be mistaken for a broken one and replayed. */
	it("moves on even though the track played only part of its length", async () => {
		const { session, events } = sessionWith(["a", "b"]);
		await session.play(0);

		resource.playbackDuration = 5_000;
		session.skip();
		await player.goIdle();

		expect(session.queue.index).toBe(1);
		expect(events.filter((event) => event.kind === "retrying")).toEqual([]);
	});
});

describe("skipping a track still opening", () => {
	/** The panel said "Skipped" while the player was idle waiting on yt-dlp, and then the same track started. */
	it("never starts it, and opens the next one instead", async () => {
		const { describeTrack, openStream } = jest.requireMock("@lib/music/musicSource.util");
		const { session } = sessionWith(["a", "b"]);
		let release: (value: unknown) => void = () => undefined;
		describeTrack.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));

		const opening = session.play(0);
		session.skip();
		release(DESCRIBED);
		await opening;
		await new Promise((resolve) => setImmediate(resolve));

		expect(session.queue.index).toBe(1);
		expect((openStream as jest.Mock).mock.calls.map((call) => call[0] as string)).toEqual(["https://youtu.be/b"]);
	});
});

describe("stopping", () => {
	it("ends the queue rather than advancing", async () => {
		const { session, events } = sessionWith(["a", "b", "c"]);
		await session.play(0);

		session.stop();
		await player.goIdle();

		expect(events.map((event) => event.kind)).toContain("queue-ended");
	});

	/** Stop with nothing playing left its flag up, so the next queue ended after its first song. */
	it("leaves nothing behind when nothing was playing, and drops a track still opening", async () => {
		const { describeTrack, openStream } = jest.requireMock("@lib/music/musicSource.util");
		const { session, events } = sessionWith(["a"]);
		let release: (value: unknown) => void = () => undefined;
		describeTrack.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));

		const opening = session.play(0);
		session.stop();
		release(DESCRIBED);
		await opening;
		expect([openStream.mock.calls.length, session.active, events.at(-1)?.kind]).toEqual([0, false, "queue-ended"]);

		session.stop();
		session.queue = { tracks: [track("b"), track("c")], index: 0, loop: "off" };
		await session.play(0);
		resource.playbackDuration = 180_000;
		await player.goIdle();

		expect(session.queue.index).toBe(1);
	});
});

describe("the registry", () => {
	it("hands the same session back for the same guild", () => {
		const guild = { id: "guild-9" } as Guild;
		const first = sessionFor(guild, BINARIES, LOGGER as never);

		expect(sessionFor(guild, BINARIES, LOGGER as never)).toBe(first);
	});

	/** Two guilds sharing one connection would put one server's music into another's channel. */
	it("keeps guilds apart", () => {
		const one = sessionFor({ id: "guild-a" } as Guild, BINARIES, LOGGER as never);
		const two = sessionFor({ id: "guild-b" } as Guild, BINARIES, LOGGER as never);

		expect(one).not.toBe(two);
		expect(findSession("guild-a")).toBe(one);
	});

	it("destroys every session on shutdown, so a restart leaves no bot sitting in a channel", () => {
		sessionFor({ id: "guild-c" } as Guild, BINARIES, LOGGER as never);
		sessionFor({ id: "guild-d" } as Guild, BINARIES, LOGGER as never);

		destroyAllSessions();

		expect(findSession("guild-c")).toBeNull();
		expect(findSession("guild-d")).toBeNull();
	});

	it("forgets a session once it is destroyed", async () => {
		const { session } = sessionWith(["a"]);
		await session.play(0);
		session.destroy();

		expect(findSession("guild-1")).toBeNull();
	});

	/** A listener that throws must not take the session down with it. */
	it("survives a listener that throws", async () => {
		const { session } = sessionWith(["a"]);
		session.on(() => {
			throw new Error("boom");
		});

		await expect(session.play(0)).resolves.toBeUndefined();
	});
});

describe("the volume", () => {
	/** A host with no FFmpeg plays at the track's own level, so the panel must not claim otherwise. */
	it("reports the track's own level where nothing can change it", () => {
		expect(sessionWith(["a"]).session.volume).toBe(UNITY_VOLUME);
	});

	it("cannot be set past either end", () => {
		const { session } = sessionWith(["a"], WITH_FFMPEG);

		expect(session.setVolume(10_000)).toBe(200);
		expect(session.setVolume(-10)).toBe(0);
	});

	/** A re-opened stream keeps its offset, so a volume change does not make the track look broken. */
	it("does not make a track that then finishes look like one that came apart", async () => {
		const { session, events } = sessionWith(["a", "b"], WITH_FFMPEG);

		await session.play(0);
		resource.playbackDuration = 100_000;
		session.setVolume(60);
		await new Promise((resolve) => setImmediate(resolve));

		resource.playbackDuration = 80_000;
		await player.goIdle();

		expect(events.filter((event) => event.kind === "retrying")).toEqual([]);
		expect(session.queue.index).toBe(1);
	});

	/** The player falling idle while a new stream opens is not the track ending, nor the closed one a broken one. */
	it("does not act on the player failing and falling idle while the new stream is being opened", async () => {
		const { describeTrack } = jest.requireMock("@lib/music/musicSource.util");
		const { session, events } = sessionWith(["a", "b"], WITH_FFMPEG);

		await session.play(0);

		let release: (info: unknown) => void = () => undefined;
		describeTrack.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
		session.setVolume(60);
		player.emit("error", new Error("Premature close"));
		await player.goIdle();

		expect(LOGGER.warn).not.toHaveBeenCalled();
		expect(events.filter((event) => event.kind === "retrying")).toEqual([]);
		expect(describeTrack).toHaveBeenCalledTimes(2);
		expect(session.queue.index).toBe(0);

		release(DESCRIBED);
		await new Promise((resolve) => setImmediate(resolve));
	});

	/** A second press while the first re-open waited on yt-dlp restarted the track from the beginning. */
	it("keeps the place in the track when the level changes again while it opens", async () => {
		const { describeTrack, openStream } = jest.requireMock("@lib/music/musicSource.util");
		const { session } = sessionWith(["a"], WITH_FFMPEG);
		await session.play(0);
		openStream.mockClear();

		let release: (info: unknown) => void = () => undefined;
		describeTrack.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
		resource.playbackDuration = 100_000;
		session.setVolume(60);
		session.setVolume(70);
		release(DESCRIBED);
		await new Promise((resolve) => setImmediate(resolve));

		expect(openStream).toHaveBeenCalledTimes(1);
		expect(openStream.mock.calls[0]?.[3]).toMatchObject({ seekMs: 100_000, volume: 70 });
	});

	it("waits for a paused track to be resumed", async () => {
		const { openStream } = jest.requireMock("@lib/music/musicSource.util");
		const { session } = sessionWith(["a"], WITH_FFMPEG);
		await session.play(0);
		resource.playbackDuration = 40_000;

		session.pause();
		session.setVolume(70);
		await new Promise((resolve) => setImmediate(resolve));
		expect([session.paused, openStream.mock.calls.length]).toEqual([true, 1]);

		session.resume();
		expect(session.paused).toBe(false);
		await new Promise((resolve) => setImmediate(resolve));
		expect(openStream.mock.calls.at(-1)?.[3]).toMatchObject({ seekMs: 40_000, volume: 70 });
	});

	it("opens a broadcast at the present", async () => {
		const { describeTrack, openStream } = jest.requireMock("@lib/music/musicSource.util");
		describeTrack.mockResolvedValue({ ...DESCRIBED, is_live: true });
		const { session } = sessionWith([], WITH_FFMPEG);
		session.queue = { tracks: [track("radio", null)], index: 0, loop: "off" };
		await session.play(0);
		resource.playbackDuration = 3_600_000;

		session.setVolume(70);
		await new Promise((resolve) => setImmediate(resolve));

		expect(openStream.mock.calls.at(-1)?.[3]).toMatchObject({ seekMs: 0 });
	});
});

describe("a track still opening", () => {
	/** Two plays that overlapped both opened a stream, and the older one's downloader was never stopped. */
	it("opens only the newest of two plays that overlap", async () => {
		const { describeTrack, openStream } = jest.requireMock("@lib/music/musicSource.util");
		const { session } = sessionWith(["a", "b"]);

		let releaseFirst: (info: unknown) => void = () => undefined;
		describeTrack.mockImplementationOnce(() => new Promise((resolve) => (releaseFirst = resolve)));
		const first = session.play(0);
		const second = session.play(1);
		await second;
		releaseFirst(DESCRIBED);
		await first;

		expect(openStream).toHaveBeenCalledTimes(1);
		expect(openStream.mock.calls[0]?.[0]).toBe("https://youtu.be/b");
		expect(session.queue.index).toBe(1);
	});

	/** A session that ends while yt-dlp answers has nobody left to play to, so nothing may be downloaded for it. */
	it("opens nothing for a session that ended while the track was opening", async () => {
		const { describeTrack, openStream } = jest.requireMock("@lib/music/musicSource.util");
		const { session, events } = sessionWith(["a"]);

		let release: (info: unknown) => void = () => undefined;
		describeTrack.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
		const playing = session.play(0);
		session.destroy();
		release(DESCRIBED);
		await playing;

		expect(openStream).not.toHaveBeenCalled();
		expect(events).toEqual([]);
	});
});

describe("a queue where nothing can be opened", () => {
	/** Under a queue loop, stepping past every broken track would otherwise walk the queue for ever. */
	it("ends rather than looping for ever", async () => {
		const { describeTrack } = jest.requireMock("@lib/music/musicSource.util");
		describeTrack.mockResolvedValue({ formats: [] });

		const { session, events } = sessionWith(["a", "b"]);
		session.queue = { ...session.queue, loop: "queue" };

		await session.play(0);

		expect(events.filter((event) => event.kind === "failed")).toHaveLength(3);
		expect(events.at(-1)?.kind).toBe("queue-ended");
	});

	/** A track that opens and then always breaks was replayed for ever under a loop, downloading it again each time. */
	it("ends a looped queue whose every track breaks after it opens", async () => {
		const ends: string[] = [];
		for (const loop of ["queue", "track"] as const) {
			const { session, events } = sessionWith(["a", "b"]);
			session.queue = { ...session.queue, loop };
			await session.play(0);

			resource.playbackDuration = 20_000;
			for (let idle = 0; idle < 60 && session.active; idle++) await player.goIdle();

			ends.push(`${loop}: ${events.at(-1)?.kind ?? "nothing"}`);
			session.destroy();
		}

		expect(ends).toEqual(["queue: queue-ended", "track: queue-ended"]);
	});

	it("steps past a track yt-dlp could not describe at all", async () => {
		const { describeTrack } = jest.requireMock("@lib/music/musicSource.util");
		describeTrack.mockRejectedValueOnce(new Error("yt-dlp exited 1"));

		const { session, events } = sessionWith(["broken", "fine"]);
		await session.play(0);

		expect(events).toContainEqual(expect.objectContaining({ kind: "failed" }));
		expect(session.queue.index).toBe(1);
	});
});

describe("what the session says about each track", () => {
	/** Played is counted from these, so a retry or a volume change must not count the same song twice. */
	it("marks a track opened again where it was as resumed, and a fresh start as not", async () => {
		const { session, events } = sessionWith(["song"]);

		await session.play(0);
		await session.play(0, { seekMs: 30_000, resumed: true });

		expect(events.filter((event) => event.kind === "track").map((event) => event.resumed)).toEqual([false, true]);
	});

	/** The reason a track was given up on is what tells a flagged host from a broken track. */
	it("gives each failure the reason it was given up for", async () => {
		const { describeTrack } = jest.requireMock("@lib/music/musicSource.util");
		describeTrack
			.mockResolvedValueOnce({ formats: [] })
			.mockRejectedValueOnce(new Error("ERROR: Sign in to confirm you’re not a bot"))
			.mockRejectedValueOnce(new Error("something nobody has seen"));

		const { session, events } = sessionWith(["a", "b", "c", "fine"]);
		await session.play(0);

		const failed = events.flatMap((event) => (event.kind === "failed" ? [event.problem] : []));
		expect(failed).toEqual(["unplayable", "bot-check", "error"]);
	});
});

describe("the live panel", () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	/** A progress bar that only moves when somebody presses something is not a progress bar. */
	it("rewrites the message as the track plays", async () => {
		const edit = jest.fn(() => Promise.resolve(undefined));
		const { session } = sessionWith(["a"]);

		await session.play(0);
		session.watchPanel({ userId: "100000000000000001", page: 0, edit });
		await jest.advanceTimersByTimeAsync(0);
		edit.mockClear();

		await jest.advanceTimersByTimeAsync(PANEL_REFRESH_MS);

		expect(edit).toHaveBeenCalledTimes(1);
	});

	it("says the bot has left as its last edit", async () => {
		const edit = jest.fn((payload: unknown) => Promise.resolve(payload));
		const { session } = sessionWith(["a"]);
		await session.play(0);
		session.watchPanel({ userId: "100000000000000001", page: 0, edit });

		session.destroy();
		await jest.advanceTimersByTimeAsync(0);

		expect(JSON.stringify(edit.mock.calls.at(-1)?.[0])).toContain("I have left the voice channel.");
	});

	/** A deleted message answers with a 404 for ever, so retrying it every ten seconds is pure noise. */
	it("drops a panel that cannot be edited rather than retrying it", async () => {
		const edit = jest.fn(() => Promise.reject(new Error("Unknown Message")));
		const { session } = sessionWith(["a"]);

		await session.play(0);
		session.watchPanel({ userId: "100000000000000001", page: 0, edit });

		jest.advanceTimersByTime(PANEL_REFRESH_MS);
		await Promise.resolve();
		await Promise.resolve();
		edit.mockClear();

		jest.advanceTimersByTime(PANEL_REFRESH_MS * 3);

		expect(edit).not.toHaveBeenCalled();
	});
});

describe("the now-playing card", () => {
	const OWNER = "100000000000000001";
	const uploaded = (url: string) => ({ attachments: [{ name: "now-playing.jpg", url }] });

	/** Re-sending the picture on every five-second refresh would be a steady upload for a static image. */
	it("refers to the uploaded card afterwards instead of sending it again", async () => {
		const { session } = sessionWith(["a"]);
		await session.play(0);

		const first = await session.panelMessage(OWNER);
		session.rememberCard(first.cardFor, uploaded("https://cdn.discordapp.com/attachments/1/2/now-playing.jpg"));
		const next = await session.panelMessage(OWNER);

		expect(next.payload.files).toBeUndefined();
		expect(JSON.stringify(next.payload.components[0]?.toJSON())).toContain("cdn.discordapp.com/attachments/1/2");
	});

	/** An address remembered for one track must never end up under the next one. */
	it("ignores an upload that belongs to a track no longer playing", async () => {
		const { session } = sessionWith(["a", "b"]);
		await session.play(0);
		const stale = await session.panelMessage(OWNER);

		await session.play(1);
		session.rememberCard(stale.cardFor, uploaded("https://cdn.discordapp.com/attachments/old/now-playing.jpg"));

		expect(JSON.stringify((await session.panelMessage(OWNER)).payload.components[0]?.toJSON())).not.toContain(
			"attachments/old",
		);
	});

	it("falls back to the thumbnail layout, and drops any old picture, when the card cannot be drawn", async () => {
		const { renderMusicCard } = jest.requireMock("@lib/canvas/musicCard.util");
		renderMusicCard.mockRejectedValueOnce(new Error("no fonts"));
		const { session } = sessionWith(["a"]);
		await session.play(0);

		const { payload } = await session.panelMessage(OWNER);

		expect(payload.files).toBeUndefined();
		expect(payload.attachments).toEqual([]);
	});
});

describe("a downloader that says why it stopped", () => {
	/** The options the session handed its most recent stream, which is where it listens for the downloader. */
	function lastProblemHandler(): (reason: string) => void {
		const { openStream } = jest.requireMock("@lib/music/musicSource.util");
		const calls = (openStream as jest.Mock).mock.calls;
		const options = calls.at(-1)?.[3] as { onProblem?: (reason: string) => void };

		return options.onProblem ?? (() => undefined);
	}

	it("gives a 403 one fresh try, then moves on and says why", async () => {
		const { session, events } = sessionWith(["a", "b"]);
		await session.play(0);

		lastProblemHandler()("ERROR: unable to download video data: HTTP Error 403: Forbidden");
		await player.goIdle();
		expect(events.filter((event) => event.kind === "retrying")).toHaveLength(1);

		lastProblemHandler()("ERROR: unable to download video data: HTTP Error 403: Forbidden");
		await player.goIdle();

		expect(session.queue.index).toBe(1);
		expect(session.notice()).toContain("music:setup");
	});

	it("warns once when a host YouTube has turned away fails the whole queue", async () => {
		const { session } = sessionWith(["a", "b", "c"]);
		await session.play(0);

		for (let tracks = 0; tracks < 3; tracks += 1) {
			lastProblemHandler()("ERROR: Sign in to confirm you're not a bot");
			await player.goIdle();
		}

		expect(LOGGER.warn.mock.calls).toEqual([
			[expect.objectContaining({ guildId: session.guildId }), expect.stringContaining("not a bot")],
		]);
	});

	/** YouTube refuses a first download now and then, and the fresh try plays it; warning then was a false alarm. */
	it("stays quiet about a 403 that the fresh try gets past", async () => {
		const { session } = sessionWith(["a", "b"]);
		await session.play(0);

		lastProblemHandler()("ERROR: unable to download video data: HTTP Error 403: Forbidden");
		await player.goIdle();

		expect(LOGGER.warn).not.toHaveBeenCalled();
		expect(LOGGER.debug).toHaveBeenCalledWith(
			expect.objectContaining({ reason: expect.stringContaining("403"), attempt: 1 }),
			expect.any(String),
		);
	});

	/** Looking afresh is the point of the one retry, so the cached description must not be reused for it. */
	it("forgets the cached description of a refused track", async () => {
		const { forgetDescription } = jest.requireMock("@lib/music/musicSource.util");
		const { session } = sessionWith(["a"]);
		await session.play(0);

		lastProblemHandler()("HTTP Error 403: Forbidden");

		expect(forgetDescription).toHaveBeenCalledWith("https://youtu.be/a", BINARIES);
	});

	/** A stream the session closed on purpose — a skip, a volume change — can still report as it dies. */
	it("ignores a complaint from a stream that has already been replaced", async () => {
		const { session, events } = sessionWith(["a", "b"]);
		await session.play(0);
		const stale = lastProblemHandler();

		await session.play(0);
		stale("ERROR: [youtube] abc: Video unavailable");
		await player.goIdle();

		expect(events.filter((event) => event.kind === "retrying")).toHaveLength(1);
	});
});
