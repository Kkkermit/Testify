import {
	AudioPlayerStatus,
	type AudioResource,
	createAudioPlayer,
	createAudioResource,
	entersState,
	joinVoiceChannel,
	NoSubscriberBehavior,
	StreamType,
	type VoiceConnection,
	VoiceConnectionStatus,
} from "@discordjs/voice";
import { AttachmentBuilder, type Guild, type VoiceBasedChannel } from "discord.js";
import { toError, UserFacingError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { type Logger } from "@core/logger";
import { fetchArtwork, MUSIC_CARD_NAME, renderMusicCard } from "@lib/canvas/musicCard.util";
import { type ContainerMessageWithFiles } from "@lib/discord/discord.types";
import { escapeMarkdown } from "@lib/format/format.util";
import {
	DEFAULT_VOLUME,
	EMPTY_QUEUE,
	MAX_TRACK_ATTEMPTS,
	RETRIES_AFTER,
	UNITY_VOLUME,
} from "@lib/music/music.constants";
import {
	type MusicBinaries,
	type StreamShape,
	type DownloadProblem,
	type LoopMode,
	type QueueState,
	type Track,
	type OpenStream,
} from "@lib/music/music.types";
import { clampVolume, planStream } from "@lib/music/musicFormat.util";
import { musicPanel, type PanelState } from "@lib/music/musicPanel.util";
import { aboutTheTrack, classifyProblem } from "@lib/music/musicProblem.util";
import { currentTrack, decideOnIdle, endedEarly, finished } from "@lib/music/musicQueue.util";
import { describeTrack, forgetDescription, openStream, withDetails } from "@lib/music/musicSource.util";
import { type MusicReason } from "@testify/shared";

/** One guild's voice connection, player and queue, and the rules for moving between tracks. */

const READY_TIMEOUT_MS = 20_000;

/** Long enough to survive a region change, short enough that a real disconnect is not held open. */
const RECONNECT_GRACE_MS = 5_000;

const LEAVE_AFTER_IDLE_MS = 120_000;

/** A track that ran out this close to its stated length was finished, since some services state one that is too long. */
const NEARLY_ALL = 0.9;

/** Discord allows five edits per five seconds in a channel, so this uses a fifth. */
export const PANEL_REFRESH_MS = 5_000;

/** How long a "skipped because…" line stays on the panel, which is long enough to be read after the next refresh. */
const NOTICE_MS = 60_000;

/** A host YouTube has turned away fails every track of a queue in the same way, which is one fault and not fifty. */
const throttle = new ErrorThrottle();

const STREAM_TYPES: Record<StreamShape, StreamType> = {
	"webm-opus": StreamType.WebmOpus,
	"ogg-opus": StreamType.OggOpus,
	transcode: StreamType.OggOpus,
};

export type SessionEvent =
	/** `resumed` for a track opened again where it was, by a retry or a volume change, rather than started. */
	| { kind: "track"; track: Track; resumed: boolean }
	| { kind: "queue-ended" }
	| { kind: "failed"; track: Track; reason: string; problem: MusicReason }
	| { kind: "retrying"; track: Track; attempt: number };

type SessionListener = (event: SessionEvent) => void;

interface PlayOptions {
	seekMs?: number;
	resumed?: boolean;
}

/** The message the live panel rewrites, narrowed to the one call it makes so a test needs no Discord. */
interface PanelTarget {
	userId: string;
	page: number;
	/** Resolves to the edited message, which is where an uploaded card's address is read from. */
	edit(payload: ContainerMessageWithFiles): Promise<unknown>;
}

/** A panel to send, and the track whose card it uploads, so the sender can say where Discord put it. */
interface PanelMessage {
	payload: ContainerMessageWithFiles;
	cardFor: string | null;
}

/** The current track's drawn card, and its address once a message has uploaded it. */
interface Card {
	trackUrl: string;
	image: Promise<Buffer | null>;
	uploaded: string | null;
}

function uploadedUrl(message: unknown, name: string): string | null {
	if (typeof message !== "object" || message === null || !("attachments" in message)) return null;

	const { attachments } = message as {
		attachments: { find(match: (attachment: { name: string }) => boolean): { url: string } | undefined };
	};

	return attachments.find((attachment) => attachment.name === name)?.url ?? null;
}

export class MusicSession {
	readonly guildId: string;
	queue: QueueState = EMPTY_QUEUE;

	readonly #player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
	readonly #binaries: MusicBinaries;
	readonly #logger: Logger;
	readonly #listeners = new Set<SessionListener>();

	#connection: VoiceConnection | null = null;
	#stream: OpenStream | null = null;
	#resource: AudioResource | null = null;
	#attempts = 0;
	#stopping = false;
	#skipped = false;
	#failures = 0;
	/** Tracks given up on since one last played to its end, so a loop of broken tracks ends rather than replaying them. */
	#givenUp = 0;
	/** What the downloader of the current stream said before it died, when it said something that matters. */
	#problem: DownloadProblem | null = null;
	#problemReason: string | null = null;
	/** Bumped per stream, so a stream closed on purpose cannot report into the one that replaced it. */
	#generation = 0;
	#notice: { text: string; at: number } | null = null;
	#volume: number;
	/** The level the current stream was opened at, which a change made while paused leaves behind until it resumes. */
	#openedAt: number;
	#offsetMs = 0;
	#reopening = false;
	#joining = false;
	#panel: PanelTarget | null = null;
	#ticker: NodeJS.Timeout | null = null;
	#leaveTimer: NodeJS.Timeout | null = null;
	#aloneTimer: NodeJS.Timeout | null = null;
	#destroyed = false;
	#card: Card | null = null;

	constructor(guildId: string, binaries: MusicBinaries, logger: Logger) {
		this.guildId = guildId;
		this.#binaries = binaries;
		this.#logger = logger;
		this.#volume = binaries.ffmpeg === null ? UNITY_VOLUME : DEFAULT_VOLUME;
		this.#openedAt = this.#volume;

		this.#player.on(AudioPlayerStatus.Idle, () => void this.#onIdle());
		this.#player.on("error", (error) => {
			// The player reports a stream closed on purpose, for a new level or the track before, as one that broke.
			if (this.#reopening) return;

			// Never fatal, and never the whole error, which stringifies kilobytes of stream internals.
			const repeats = throttle.repeats(`${guildId}:stream`);
			if (repeats === null) return;
			this.#logger.warn(
				{ guildId, reason: error.message, track: currentTrack(this.queue)?.url ?? null, ...repeats },
				"[MUSIC] A track's audio broke off. It is opened again where it stopped, or skipped if that keeps failing.",
			);
		});
	}

	on(listener: SessionListener): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	#emit(event: SessionEvent): void {
		for (const listener of this.#listeners) {
			try {
				listener(event);
			} catch (error) {
				this.#logger.warn({ err: toError(error), guildId: this.guildId }, "[MUSIC] A session listener threw.");
			}
		}
	}

	get playing(): boolean {
		return this.#player.state.status === AudioPlayerStatus.Playing;
	}

	get paused(): boolean {
		return !this.#reopening && this.#player.state.status === AudioPlayerStatus.Paused;
	}

	/** Playing, paused, or opening a track; a queue that has run out is not, even with its last track still listed. */
	get active(): boolean {
		return this.#reopening || this.#player.state.status !== AudioPlayerStatus.Idle;
	}

	get joining(): boolean {
		return this.#joining;
	}

	get channelId(): string | null {
		return this.#connection?.joinConfig.channelId ?? null;
	}

	get volume(): number {
		return this.#volume;
	}

	/** The session owns the guild's player, so anything wiring a panel to it reports through the same log. */
	get logger(): Logger {
		return this.#logger;
	}

	/** Changing the level means re-encoding, and only FFmpeg can do that. */
	get canSetVolume(): boolean {
		return this.#binaries.ffmpeg !== null;
	}

	/** How far into the track the player has got, including the offset a re-opened stream started at. */
	get playedMs(): number {
		return this.#offsetMs + (this.#resource?.playbackDuration ?? 0);
	}

	async connect(channel: VoiceBasedChannel): Promise<void> {
		if (this.#connection !== null && this.channelId === channel.id) return;

		this.#hangUp();
		const connection = joinVoiceChannel({
			channelId: channel.id,
			guildId: channel.guild.id,
			adapterCreator: channel.guild.voiceAdapterCreator,
			selfDeaf: true,
		});

		this.#connection = connection;
		this.#joining = true;
		this.#endWith(connection);
		connection.subscribe(this.#player);

		try {
			await entersState(connection, VoiceConnectionStatus.Ready, READY_TIMEOUT_MS);
		} catch (error) {
			this.#logger.warn(
				{ err: toError(error), guildId: this.guildId, channelId: channel.id },
				"[MUSIC] Could not join a voice channel. If this keeps happening, check the host lets UDP traffic out.",
			);
			if (this.#connection === connection) this.destroy();
			throw new UserFacingError("I could not connect to that voice channel. Try again, or try another channel.");
		} finally {
			if (this.#connection === connection) this.#joining = false;
		}
	}

	#endWith(connection: VoiceConnection): void {
		const gone = (): void => {
			if (this.#connection === connection) this.destroy();
		};

		connection.on("error", (error) => {
			this.#logger.warn({ err: error, guildId: this.guildId }, "[MUSIC] The voice connection reported a problem.");
		});
		connection.on(VoiceConnectionStatus.Destroyed, gone);

		// A region change arrives as a disconnect and recovers on its own; anything longer is a real departure.
		connection.on(VoiceConnectionStatus.Disconnected, () => {
			void Promise.race([
				entersState(connection, VoiceConnectionStatus.Signalling, RECONNECT_GRACE_MS),
				entersState(connection, VoiceConnectionStatus.Connecting, RECONNECT_GRACE_MS),
			]).catch(gone);
		});

		// After any other loss the library asks to rejoin, which Discord never answers for a channel that was deleted.
		let lost: NodeJS.Timeout | undefined;
		connection.on("stateChange", (before, after) => {
			if (after.status === VoiceConnectionStatus.Ready) clearTimeout(lost);
			else if (before.status === VoiceConnectionStatus.Ready) lost = setTimeout(gone, READY_TIMEOUT_MS).unref();
		});
	}

	#hangUp(): void {
		const connection = this.#connection;
		this.#connection = null;
		// discord.js destroys it when the bot leaves the server, and destroying one twice throws.
		if (connection !== null && connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
	}

	setListened(listened: boolean): void {
		if (listened) {
			this.#clearAloneTimer();
			return;
		}
		if (this.#aloneTimer !== null || this.#destroyed) return;

		this.#aloneTimer = setTimeout(
			() => this.destroy("Everybody left the voice channel, so I did too."),
			LEAVE_AFTER_IDLE_MS,
		);
		this.#aloneTimer.unref();
	}

	async play(index: number, options: PlayOptions = {}): Promise<void> {
		const listed = this.queue.tracks[index];
		if (listed === undefined) return;

		let track = listed;
		const seekMs = this.canSetVolume ? Math.max(0, Math.round(options.seekMs ?? 0)) : 0;

		this.queue = { ...this.queue, index };

		let failure: { text: string; problem: MusicReason } | null = null;
		const generation = ++this.#generation;
		// A later play, or the session ending, takes over while this one waits on yt-dlp, and its stream must never open.
		const superseded = (): boolean => this.#destroyed || generation !== this.#generation;

		try {
			// Closing leaves the player idle for as long as yt-dlp takes to answer, which must not advance the queue.
			this.#reopening = true;
			this.#closeStream();
			this.#offsetMs = seekMs;

			this.#problem = null;
			this.#problemReason = null;

			const info = await describeTrack(track.url, this.#binaries);
			if (superseded()) return;

			if (info !== null) track = this.#describeCurrent(withDetails(track, info));

			// A broadcast arrives as it happens, so seeking into one is silence for as long as the seek.
			const startMs = info?.is_live === true ? 0 : seekMs;
			// Read after the wait, so a level changed while the track was opening is the one it opens at.
			const filtered = this.canSetVolume && (this.#volume !== UNITY_VOLUME || startMs > 0);
			const plan = info === null ? null : planStream(info.formats ?? [], { ffmpeg: this.canSetVolume, filtered });

			if (plan === null) {
				failure = {
					text: this.canSetVolume
						? "no playable audio was offered for it."
						: "it is not offered in a format Discord can play, and FFmpeg is not installed.",
					problem: "unplayable",
				};
			} else {
				const stream = openStream(track.url, plan, this.#binaries, {
					volume: this.#volume,
					seekMs: startMs,
					onProblem: (reason) => this.#onProblem(generation, track, reason),
				});
				const resource = createAudioResource(stream.stream, { inputType: STREAM_TYPES[plan.shape] });

				this.#stream = stream;
				this.#resource = resource;
				this.#offsetMs = startMs;
				this.#openedAt = this.#volume;
				this.#skipped = false;
				this.#failures = 0;
				this.#clearLeaveTimer();
				this.#player.play(resource);
			}
		} catch (error) {
			if (superseded()) return;
			// One track that will not open is not the end of the queue, so it is stepped over with the reason.
			failure = this.#openFailure(track, error);
		} finally {
			if (generation === this.#generation) this.#reopening = false;
		}

		if (failure !== null) {
			this.#notify(`Skipped **${escapeMarkdown(track.title)}** — ${failure.text}`);
			this.#emit({ kind: "failed", track, reason: failure.text, problem: failure.problem });
			await this.#advancePast();
			return;
		}

		this.#cardFor(track);
		this.#startTicker();
		this.#emit({ kind: "track", track, resumed: options.resumed === true });
		void this.refreshPanel();
	}

	#describeCurrent(track: Track): Track {
		this.queue = {
			...this.queue,
			tracks: this.queue.tracks.map((queued, at) => (at === this.queue.index ? track : queued)),
		};
		return track;
	}

	async #onIdle(): Promise<void> {
		// A stream being swapped out under the player is not the track ending.
		if (this.#destroyed || this.#reopening) return;

		const track = currentTrack(this.queue);
		const problem = this.#problem;
		const playedMs = this.playedMs;
		const statedMs = track?.durationMs ?? null;
		// Opened again where it stopped with nothing more to come, so another go would find nothing either.
		const ranOut = problem === null && this.#offsetMs > 0 && playedMs === this.#offsetMs;
		const expectedMs = ranOut && playedMs >= (statedMs ?? 0) * NEARLY_ALL ? null : statedMs;
		const brokeEarly = !this.#skipped && !this.#stopping && endedEarly(playedMs, expectedMs);
		const decision = decideOnIdle({
			state: this.queue,
			playedMs,
			expectedMs,
			attempts: this.#attempts,
			stopping: this.#stopping,
			skipped: this.#skipped,
			attemptsAllowed: ranOut ? 0 : problem === null ? MAX_TRACK_ATTEMPTS : RETRIES_AFTER[problem.kind],
		});

		this.#closeStream();

		if (decision.action === "retry" && track !== null) {
			if (this.#problemReason !== null) {
				this.#logger.debug(
					{ guildId: this.guildId, reason: this.#problemReason, track: track.url, attempt: decision.attempt },
					"[MUSIC] The download stopped, so the track is being opened again.",
				);
			}
			this.#attempts = decision.attempt;
			this.#emit({ kind: "retrying", track, attempt: decision.attempt });
			await this.play(this.queue.index, { seekMs: playedMs, resumed: true });
			return;
		}

		// Given up on: the panel is the only place anybody in the channel would find out why.
		if (brokeEarly && track !== null) {
			this.#warnGaveUp(track, problem);
			this.#notify(`Skipped **${escapeMarkdown(track.title)}** — ${problem?.advice ?? "the stream kept breaking."}`);
			this.#emit({
				kind: "failed",
				track,
				reason: problem?.advice ?? "the stream kept breaking",
				problem: problem?.kind ?? "broken",
			});
			this.#givenUp += 1;
		} else if (!this.#skipped && !this.#stopping) {
			this.#givenUp = 0;
		}

		this.#attempts = 0;

		if (decision.action === "play" && this.#givenUp <= this.queue.tracks.length) {
			await this.play(decision.index);
			return;
		}

		this.#stopping = false;
		this.#givenUp = 0;
		this.#endQueue();
	}

	#onProblem(generation: number, track: Track, reason: string): void {
		if (generation !== this.#generation) return;

		const problem = classifyProblem(reason);
		this.#problem = problem;
		this.#problemReason = reason;
		// A refused track is described afresh next time, in case what it was refused for has changed.
		if (problem !== null) forgetDescription(track.url, this.#binaries);
	}

	/** Only a track given up on is worth a warning; a 403 the fresh try gets past cost the listener nothing. */
	#warnGaveUp(track: Track, problem: DownloadProblem | null): void {
		if (this.#problemReason === null) return;
		const repeats = throttle.repeats(`${this.guildId}:gave-up:${problem?.kind ?? "unknown"}`);
		if (repeats === null) return;

		this.#logger.warn(
			{
				guildId: this.guildId,
				reason: this.#problemReason,
				track: track.url,
				ytDlp: this.#binaries.ytDlpVersion ?? null,
				...repeats,
			},
			`[MUSIC] Skipped a track. ${problem?.advice.replaceAll("`", "") ?? "Its download kept failing, and the reason field has what the downloader said."}`,
		);
	}

	/** Why a track would not open, as the panel words it; only a failure nothing recognises is worth a warning. */
	#openFailure(track: Track, error: unknown): { text: string; problem: MusicReason } {
		const known = classifyProblem(toError(error).message);

		if (known !== null && aboutTheTrack(known)) {
			this.#logger.debug(
				{ guildId: this.guildId, track: track.url, problem: known.kind },
				"[MUSIC] Skipped a track nobody can play from here.",
			);
			return { text: known.advice, problem: known.kind };
		}

		const repeats = throttle.repeats(`${this.guildId}:open:${known?.kind ?? "unknown"}`);
		if (repeats !== null) {
			this.#logger.warn(
				{ err: toError(error), guildId: this.guildId, track: track.url, ...repeats },
				"[MUSIC] Skipped a track that could not be opened.",
			);
		}
		return { text: known?.advice ?? "it could not be opened.", problem: known?.kind ?? "error" };
	}

	#notify(text: string, now = Date.now()): void {
		this.#notice = { text, at: now };
	}

	/** The last thing that went wrong, while it is still recent enough to be the thing somebody is wondering about. */
	notice(now = Date.now()): string | undefined {
		if (this.#notice === null || now - this.#notice.at > NOTICE_MS) return undefined;

		return this.#notice.text;
	}

	/** Moves past a track that would not open; once every track has been tried the queue ends rather than looping. */
	async #advancePast(): Promise<void> {
		this.#skipped = true;
		this.#attempts = 0;
		this.#failures += 1;

		if (this.#failures > this.queue.tracks.length) {
			this.#failures = 0;
			this.#endQueue();
			return;
		}

		await this.#onIdle();
	}

	#endQueue(): void {
		this.queue = finished(this.queue);
		this.#stopTicker();
		this.#emit({ kind: "queue-ended" });
		void this.refreshPanel();
		this.#startLeaveTimer();
	}

	skip(): void {
		this.#skipped = true;

		// While a track opens the player is already idle, so stopping it would let that track start anyway.
		if (this.#reopening && this.#player.state.status === AudioPlayerStatus.Idle) {
			this.#generation += 1;
			this.#reopening = false;
			void this.#onIdle();
			return;
		}

		this.#player.stop(true);
	}

	/** Clears the queue and its repeat, keeping only the last track so the panel can offer it again. */
	stop(): void {
		const last = currentTrack(this.queue) ?? this.queue.tracks.at(-1);
		this.queue = finished({ ...EMPTY_QUEUE, tracks: last === undefined ? [] : [last] });

		// An idle player never falls idle again, so the flag would wait for the next queue and end that instead.
		if (this.#player.state.status === AudioPlayerStatus.Idle) {
			if (!this.#reopening) return;

			// A track still opening is dropped before its stream starts.
			this.#generation += 1;
			this.#reopening = false;
			this.#endQueue();
			return;
		}

		this.#stopping = true;
		this.#player.stop(true);
	}

	pause(): boolean {
		return this.#player.pause(true);
	}

	resume(): boolean {
		if (this.paused && this.#volume !== this.#openedAt) {
			this.#playSoon(this.queue.index, { seekMs: this.playedMs, resumed: true });
			return true;
		}

		return this.#player.unpause();
	}

	setLoop(loop: LoopMode): void {
		this.queue = { ...this.queue, loop };
	}

	/**
	 * Sets the level and re-opens the track where it was, unawaited because yt-dlp takes longer than a button may. A
	 * paused track waits for its resume, since opening it again would start it.
	 */
	setVolume(volume: number): number {
		this.#volume = clampVolume(volume);

		// A track still opening picks the new level up when it is ready, at the place it was opening from.
		if (!this.#reopening && this.active && !this.paused && currentTrack(this.queue) !== null) {
			this.#playSoon(this.queue.index, { seekMs: this.playedMs, resumed: true });
		}

		return this.#volume;
	}

	/** Back one track, or to the start of this one when there is nothing before it; after the end, the last one again. */
	previous(): void {
		const { tracks, index } = this.queue;
		if (tracks.length === 0) return;

		this.#attempts = 0;
		this.#playSoon(Math.max(0, Math.min(index, tracks.length) - 1));
	}

	/**
	 * Starts a track without waiting; `play` marks itself as re-opening first, so the idle in between is not an ending.
	 */
	#playSoon(index: number, options: PlayOptions = {}): void {
		void this.play(index, options).catch((error: unknown) => {
			this.#logger.warn({ err: toError(error), guildId: this.guildId }, "[MUSIC] Could not start a track.");
		});
	}

	/** Drawn once per track and started as the track starts, so a refresh rarely has to wait for it. */
	#cardFor(track: Track): Card {
		if (this.#card?.trackUrl !== track.url) {
			this.#card = { trackUrl: track.url, image: this.#drawCard(track), uploaded: null };
		}

		return this.#card;
	}

	async #drawCard(track: Track): Promise<Buffer | null> {
		try {
			return await renderMusicCard(track, await fetchArtwork(track.thumbnail));
		} catch (error) {
			// Without a card the panel falls back to the thumbnail beside the title, which is still a working player.
			this.#logger.debug(
				{ err: toError(error), guildId: this.guildId },
				"[MUSIC] Could not draw the now-playing card.",
			);
			return null;
		}
	}

	/** The card is uploaded with the first message that shows a track, and referred to by its address after that. */
	async panelMessage(userId: string, note?: string, page = 0): Promise<PanelMessage> {
		const state: PanelState = {
			queue: this.queue,
			playedMs: this.playedMs,
			paused: this.paused,
			volume: this.#volume,
			canSetVolume: this.canSetVolume,
			page,
			note: note ?? this.notice(),
		};
		const track = currentTrack(this.queue);
		const plain: PanelMessage = { payload: { ...musicPanel(state, userId), attachments: [] }, cardFor: null };
		if (track === null) return plain;

		const card = this.#cardFor(track);
		if (card.uploaded !== null)
			return { payload: musicPanel({ ...state, card: card.uploaded }, userId), cardFor: null };

		const image = await card.image;
		if (image === null) return plain;

		return {
			payload: {
				...musicPanel({ ...state, card: `attachment://${MUSIC_CARD_NAME}` }, userId),
				files: [new AttachmentBuilder(image, { name: MUSIC_CARD_NAME })],
			},
			cardFor: track.url,
		};
	}

	/** Reads where Discord stored a card a message just uploaded, so later edits refer to it rather than send it again. */
	rememberCard(cardFor: string | null, message: unknown): void {
		if (cardFor === null || this.#card?.trackUrl !== cardFor) return;

		const url = uploadedUrl(message, MUSIC_CARD_NAME);
		if (url !== null) this.#card.uploaded = url;
	}

	/** Points the live panel at a message, so the progress bar keeps up with what is actually playing. */
	watchPanel(target: PanelTarget): void {
		this.#panel = target;
		if (this.playing) this.#startTicker();
	}

	async refreshPanel(): Promise<void> {
		const panel = this.#panel;
		if (panel === null) return;

		try {
			const { payload, cardFor } = await this.panelMessage(panel.userId, undefined, panel.page);
			this.rememberCard(cardFor, await panel.edit(payload));
		} catch (error) {
			// A deleted or unreachable message is the ordinary end of a panel, not something to keep retrying.
			this.#logger.debug(
				{ err: toError(error), guildId: this.guildId },
				"[MUSIC] Dropped a panel that could not be edited.",
			);
			this.#panel = null;
			this.#stopTicker();
		}
	}

	#startTicker(): void {
		if (this.#ticker !== null || this.#panel === null) return;

		this.#ticker = setInterval(() => {
			if (this.playing) void this.refreshPanel();
		}, PANEL_REFRESH_MS);
		this.#ticker.unref();
	}

	#stopTicker(): void {
		if (this.#ticker !== null) clearInterval(this.#ticker);
		this.#ticker = null;
	}

	#closeStream(): void {
		this.#stream?.close();
		this.#stream = null;
		this.#resource = null;
		this.#offsetMs = 0;
	}

	#clearLeaveTimer(): void {
		if (this.#leaveTimer !== null) clearTimeout(this.#leaveTimer);
		this.#leaveTimer = null;
	}

	#clearAloneTimer(): void {
		if (this.#aloneTimer !== null) clearTimeout(this.#aloneTimer);
		this.#aloneTimer = null;
	}

	#startLeaveTimer(): void {
		this.#clearLeaveTimer();
		this.#leaveTimer = setTimeout(() => this.destroy(), LEAVE_AFTER_IDLE_MS);
		this.#leaveTimer.unref();
	}

	/** Its last act is on the panel, which would otherwise go on counting down a song nobody is playing. */
	destroy(farewell = "I have left the voice channel."): void {
		if (this.#destroyed) return;
		this.#destroyed = true;
		sessions.delete(this.guildId);

		this.#clearLeaveTimer();
		this.#clearAloneTimer();
		this.#stopTicker();
		this.#closeStream();
		this.#player.stop(true);
		this.#hangUp();
		this.#listeners.clear();

		this.queue = EMPTY_QUEUE;
		this.#notify(farewell);
		void this.refreshPanel();
		this.#panel = null;
	}
}

/** Live voice sessions, one per guild, held in memory because a connection cannot live in a database. */
const sessions = new Map<string, MusicSession>();

export function sessionFor(guild: Guild, binaries: MusicBinaries, logger: Logger): MusicSession {
	const existing = sessions.get(guild.id);
	if (existing !== undefined) return existing;

	const created = new MusicSession(guild.id, binaries, logger);
	sessions.set(guild.id, created);

	return created;
}

export function findSession(guildId: string): MusicSession | null {
	return sessions.get(guildId) ?? null;
}

/** Called from shutdown, so a restart does not leave the bot sitting silently in voice channels. */
export function destroyAllSessions(): void {
	for (const session of [...sessions.values()]) session.destroy();
}
