# The music system, and why the removal notice is gone

It was deleted in `9541ec6` and rebuilt in September 2026 on a different architecture. The old conclusion —
"SoundCloud serves DRM, so this cannot work" — was **not right**, and the reasoning is worth keeping so it is
not reached again:

- **yt-dlp refuses DRM formats by design.** Its SoundCloud extractor marks only `ctr-`/`cbc-` protocols as
  protected and skips them, keeping `progressive`, `hls` and `hls-aes`. Nothing is decrypted, and nothing here
  ever will be. The old stack asked for the wrong transcoding.
- **The FFmpeg segfault is real and now irrelevant.** `ffmpeg-static` still dies with SIGSEGV on any hostname
  (re-verified on 5.3.0, glibc 2.39: loopback exits 183, a hostname exits 139). It only fires on DNS, so
  **yt-dlp owns every HTTP request and FFmpeg only ever reads `pipe:0`**. The old loopback `StreamRelay` is
  gone with the bug it worked around.

**Opus can pass straight through, which is what makes this small.** Discord wants Opus at 48 kHz and both
sources already offer it, so at the track's own level nothing is decoded: YouTube's WebM/Opus goes to
`StreamType.WebmOpus`, SoundCloud's progressive Opus to `StreamType.OggOpus`. That is why there is **no Opus
library** — `@discordjs/opus` and `opusscript` are both unnecessary — and **no sodium**, because
`@discordjs/voice` reaches Node's own `aes-256-gcm`. One new dependency, `@discordjs/voice`, and no native
modules.

**Both binaries are optional dependencies, resolved at runtime.** `ffmpeg-static` and `youtube-dl-exec` are in
`optionalDependencies`, which is the whole trick: npm installs them on a normal machine and **skips them
without failing** when the download cannot happen, so `npm ci` in CI is never hostage to GitHub being
reachable. Proved rather than assumed — with them as ordinary dependencies a blocked download aborts the whole
install; as optional ones the install succeeds and the packages are absent.

Lookup order is `MUSIC_*_PATH` → `PATH` → the npm package → `bin/`, resolved from `repoRoot()` rather than the
working directory. **For yt-dlp that order is only the tie-break: the newest copy that runs wins, wherever it
lives.** A first-found order made `npm run music:setup` useless — it writes to `bin/`, which came last, so while
`youtube-dl-exec`'s copy existed the fresh one never ran. That package downloads the latest yt-dlp once, in its
`postinstall`, and never again — read out of its `scripts/postinstall.js`, not assumed — so its copy is exactly as
old as the last `npm ci`. A configured `MUSIC_YTDLP_PATH` still wins outright, because it is an explicit choice.
`/music status` prints the version and its age, and warns past `STALE_AFTER_DAYS`.

**A refusal from YouTube is not a stall, and is not retried like one.** `classifyProblem` reads what the dying
downloader said: a 403 earns one fresh try (it is sometimes an address that expired between asking and
downloading), a bot check, a refused session or an unavailable video earns none. Retrying either three times meant six more requests
to YouTube, and request volume is part of what gets a host flagged in the first place. Descriptions are cached for
ten minutes for the same reason — a volume change used to cost two extractions, and the record `resolveTracks` read to
answer `/play` was read again before the song could start — and a refused track's entry is
dropped so its one retry looks afresh. The reason lands on the panel for a minute (`NOTICE_MS`), because the log
is not where anybody in the voice channel looks. **The warning waits for the give-up.** YouTube refuses a first
download now and then and the fresh try plays it, so a refusal is noted at `debug` and only a track actually
skipped is logged at `warn` — warning on every 403 told the host to update a yt-dlp that was working.

**"The page needs to be reloaded" is YouTube refusing the host's session, not a crash** (`session`). It is YouTube's
own `playabilityStatus` reason, which yt-dlp passes through untouched because it rewrites only the sign-in, captcha
and rate-limit reasons — read out of `_video.py`, not assumed. It is handled like the bot check: no retry, a plain
search falls back to SoundCloud under "both", and `hostAdvice` tells the host to update yt-dlp or to set `/play` to
SoundCloud only.

**Age-restricted is matched before the bot check**, since YouTube opens both with "Sign in to confirm". It is a fact about
the video, so it moves no search to SoundCloud and warns no host. A service that never answers at all (`neverAnswered`)
leaves `resolveTracks` as a `ServiceError`, not a crash.

**A link is always read as a list, a hundred entries at most, and the limit is yt-dlp's own** (`--flat-playlist
--playlist-end`). `--dump-json` prints one document per entry rather than an `entries` array, so slicing the answer capped
nothing and a 5,000-song playlist queued 5,000 songs. A link that names one video stays one song whatever `list=` it
carries (`isPlaylistUrl`), and what a listing leaves out is filled in when the track opens (`withDetails`).

**What a page says about itself is cleaned once, in `trackFromInfo`**: a title or an artist becomes one line of at most 200
characters, and a picture that is not an http address is dropped. A 5,000-character title held the whole bot for twenty
seconds while it was escaped and drawn, and Discord refuses the entire player over one bad picture address.

**A search asks for one result, because only one is played.** `queueRequest` passes `results: 1`; the old
`ytsearch8:` extracted all eight in full, so a host YouTube had flagged was bot-checked eight times per `/play`, and
request volume is what gets a host flagged. The typeahead keeps its eight, but as a `--flat-playlist` search, which
reads the results page and extracts nothing. A refusal `classifyProblem` recognises leaves `resolveTracks` as a
`MusicProblemError` — a `UserFacingError` carrying the advice, not yt-dlp's text logged as a failure — and a bot check
also logs one `warn` for the host with the same advice.

**The bot never signs in to YouTube, and nothing works around a refusal.** yt-dlp runs with no account and nothing
that makes it look like a browser. A host YouTube refuses is told to update yt-dlp or to set `/play` to SoundCloud
only, which the owner console does in one click. Do not add a way to sign the bot in: getting past YouTube's bot
check is not this project's to do.

**`/play` can never be pointed at the host's own network.** yt-dlp's generic extractor fetches whatever address it is
handed, so `http://127.0.0.1:27017` or a cloud metadata address was a request the bot made for anybody in a voice
channel. Every run passes `--use-extractors default,-generic` (`SITE_EXTRACTORS`), which leaves only the site
extractors, and a site extractor that hands a link on to the generic one by name finds it missing too — read out of
`YoutubeDL.py`'s `extract_info` and `add_default_info_extractors`, not assumed. A link whose host is an address
literal, a bare name or `.local`/`.internal`/`localhost`, with or without the root's trailing dot, reads as search
text before anything runs (the dot is stripped before the sources check too), and a link to a
plain file on some other site no longer plays, which is the price. The artwork and avatars the cards draw, and the
address `/add emoji` is given, go through `fetchPicture`: `https` only, no redirect, five seconds and 8 MB at most,
counted as the body arrives rather than taken from its declared length. **It connects only to a public address**
(`getPublicHttps` in `src/lib/infra/publicFetch.util.ts`): an address written as digits is judged before connecting,
and a name through the lookup the socket itself uses, so it cannot pass a check and then resolve into the host's own
network, the cloud metadata service included. Node's `BlockList` judges an IPv4 address as IPv4-mapped IPv6, so a
`::ffff:0:0/96` rule there would refuse every IPv4 address; the IPv4 rules already cover mapped ones. **Nothing is decoded until its header says it is small enough** (`safeToDecode`, through
`image-size`): a PNG, JPEG, WebP or GIF no more than `MAX_PICTURE_SIDE` (4,096) pixels a side. A few kilobytes of PNG
can claim 50,000 pixels a side, which decodes to gigabytes and ends the process where no handler can catch it, so a
welcome background is refused on upload and checked again before every card.

> [!WARNING]
> **The two binaries take different version flags.** `ffmpeg -version` exits 0 and `ffmpeg --version` exits 8;
> `yt-dlp --version` exits 0 and `yt-dlp -version` exits 2. One hardcoded flag in the probe hid FFmpeg on every
> machine, and it looks exactly like the binary being absent. `VERSION_FLAG` holds the pair, with a test.

**The container installs them itself**, because both npm installs in the `Dockerfile` run `--ignore-scripts` —
so the optional packages would install there and stay empty. FFmpeg comes from apt, yt-dlp from its releases.
That is also the answer for Railway and anything else building the `Dockerfile`: nothing to configure. Vercel
and other serverless hosts cannot run this bot at all — a gateway client needs a persistent socket.

**FFmpeg is optional**: without it, a track that is not already Opus is refused by name rather than played as
silence, which is exactly how the old system failed.

**The download is buffered, and without that nothing plays for more than a few seconds.** Discord consumes at
real time, so with only a 64 KB pipe to write into, yt-dlp spends the whole track blocked on a full pipe — and a
downloader that has stopped reading its own socket gets the connection dropped under it, which arrives as
`ERR_STREAM_PREMATURE_CLOSE` three to five seconds in, every track, on every source. `BUFFER_BYTES` (16 MB, over
a quarter of an hour of Opus) is a `PassThrough` between the last process and the player, so an ordinary track is
downloaded once and played out of memory. On the transcoding path it goes **after** FFmpeg, because FFmpeg reads
eagerly and is what keeps yt-dlp off the pipe. `tests/lib/music/musicSource.test.ts` proves it with a downloader that
writes a megabyte and then touches a file: without the buffer the file never appears.

Two things go with it. `ytDlpStreamArgs` passes `--no-playlist` — a YouTube link copied out of a playlist carries
`&list=`, and the whole list would otherwise go down one pipe — plus `--retries` and `--socket-timeout`, so one
dropped connection costs a retry rather than the track. And **stderr is captured rather than discarded**: a
downloader that dies now says why through `onProblem`, which is the difference between a log line naming
"Sign in to confirm you are not a bot" and one saying a stream closed.

**Every download runs in a temporary folder of its own.** yt-dlp writes a stream that arrives in pieces — SoundCloud's
HLS, any `m3u8` — to `--Frag<n>.part` in its working directory, and ignores `--paths` when the output is stdout, which
it says itself ("--paths is ignored when an outputting to stdout", read out of `YoutubeDL.py`). The container runs as
`USER node` in a `/app` that root owns, so every such track failed with `[Errno 13] Permission denied: '--Frag1.part'`
and then "The downloaded file is empty", reproduced with the real yt-dlp against a local HLS stream. `openStream` now
spawns it in a fresh `mkdtemp` folder, removed when the process closes, so two downloads at once never write pieces
with the same names either. The same folder is its temporary one, because yt-dlp's one-file builds unpack themselves
there and a killed one, which is every skipped song, never clears that up. Without a temporary folder a stream that arrives whole still plays, and a write that fails
anyway is the `disk` problem, which gets no retry because every try would fail alike. Only one piece is on disk at a
time — `--concurrent-fragments` defaults to 1 and each is deleted once appended — and a song is never a file. A bot
that dies mid-track cannot clear its folders, so each is named with the process id that made it and
`sweepScratchFolders` runs once after start-up, removing a folder only when that process is gone, or, for its own id,
when the folder predates this start: a container is process 1 every time, and a development and a production bot can
share one `/tmp`.

**A stall and an ending arrive as the same event, and that distinction is the whole design.** `decideOnIdle` in
`musicQueue.util.ts` compares `AudioResource.playbackDuration` against the track's stated length: short by more
than `EARLY_TOLERANCE_MS` means it came apart, so it retries up to `MAX_TRACK_ATTEMPTS` rather than advancing, from where
it stopped wherever FFmpeg can seek. A retry that hears nothing more, with no complaint from yt-dlp, is the last one, and is called
broken only when a tenth or more is missing (`NEARLY_ALL`), because some services state a length that is too long.
Skip and Stop set flags that beat the check, and a live stream reports no duration so it can never be judged
short — unless none of it played at all, which is broken whatever its length, or a loop would download a dead broadcast
for ever. It is pure arithmetic, so every branch is a test rather than a live stall.

**The volume is an FFmpeg filter, and it is not `inlineVolume`.** That option decodes Opus to PCM, scales it
and encodes it again, which needs `@discordjs/opus`, `node-opus` or `opusscript` — read out of `prism-media`'s
`opus/Opus.js`, none of which is installed — and it would undo the passthrough on every track whether or not
anybody touched the level. So `/music volume` and the panel's two buttons instead re-open the current track
with `-af volume=`, and FFmpeg is the only thing in the stack that can do it. Six things follow:

- **The player starts at 50%, so FFmpeg is on the normal path wherever it is installed.** `DEFAULT_VOLUME` (50)
  is where a session starts and `UNITY_VOLUME` (100) is the track's own level. `planStream` takes `filtered`,
  and only a level other than `UNITY_VOLUME` or a seek sets it — so a player turned up to 100 still passes Opus
  straight through. A host with no FFmpeg starts at 100 rather than claiming a level it cannot apply, keeps
  playing, and is told plainly that the control needs one (`requireVolumeControl`, written once because both
  the command and the button ask it).
- **The re-open seeks, and the seek has to be added back.** `-ss` sits before `-i` so packets are discarded
  rather than decoded, and `MusicSession` carries the offset in `playedMs` — without it a resource that starts
  counting from zero makes every changed track look like it came apart, and `decideOnIdle` replays it.
- **A paused track waits for its resume**, because opening it again would start it, and **a broadcast is opened at the
  present**, because seeking into one is silent for as long as the seek.
- **Nothing waits for it.** yt-dlp takes longer than the three seconds Discord gives a button, so `setVolume`
  records the level, answers, and re-opens in the background.
- **The player falling idle mid-swap is not the track ending.** `play` marks itself as re-opening before it
  yields, and `#onIdle` returns while that is set.
- **Only the newest `play` opens a stream.** An older one still waiting on yt-dlp, or one whose session was destroyed
  meanwhile, opens nothing, so no download is left blocked on a pipe nobody reads; a level set while a track is
  opening is read once the open is ready, rather than starting the track again from 0:00.

**A session never outlives its voice connection, or the server has no music until a restart.** Being kicked arrives as
`Disconnected` and ends it after five seconds. Any other loss makes the library ask to rejoin, which Discord never answers
for a channel that was deleted, so a connection that leaves `Ready` has twenty seconds to come back. `followListeners`
usually ends a deleted channel's session sooner, on the event Discord sends for the people who were in it. discord.js destroys
the connection itself when the bot leaves the server, and destroying one twice throws. Every way out goes through
`destroy`, whose last act is to say so on the panel.

**The bot leaves a channel nobody is in**, two minutes after the last person goes (`followListeners`, from its own
`voiceStateUpdate` handler). It used to play the rest of the queue to nobody, for ever under a loop, and kept a
join-to-create channel open by being in it.

**A queue where nothing opens ends rather than walking itself.** Each failure to open steps past the track, and
under `loop: "queue"` that is a circle — so `#failures` bounds it at one pass and then ends the queue. Without
it the loop is microtasks, which starves the event loop rather than merely spinning.

**The panel is live: `PANEL_REFRESH_MS` rewrites it while a track plays**, so the bar moves on its own. Five
seconds is a fifth of what Discord allows a channel, and it edits through `channel.messages.edit` rather than the
interaction, because an interaction token dies after fifteen minutes and queues outlive that. An edit that fails
drops the panel instead of retrying a message that will 404 for ever, and the ticker stops when the queue does.

**Between the edits the panel still moves, because `<t:…:R>` is counted down by the reader's own client.** That
is the only animation a Discord message has, and it costs nothing. The bar beside it is drawn in box characters
inside a code span rather than in emoji: an emoji bar reflows as the head moves through it, so the whole line
appears to twitch rather than to progress.

**A finished queue sits past its end.** `#endQueue` moves the index to `tracks.length` (`finished`), where Stop
already left it, and a new request asks `session.active` — playing, paused or opening a track — rather than whether
a track is current. A queue that ended on its own used to keep its last song as the current one, so the next `/play`
queued behind a song that had already finished while the panel kept counting it down. `addTracks` is the one rule
for where new tracks go, and `queueRequest` is the one path to it, shared by `/play` and the panel's Add to queue.
It joins the channel before it decides where the tracks go, so two requests on an idle player start one track and
queue the other.

**A paused track shows "Paused · 2:13 left", never `<t:…:R>`**, because a relative timestamp keeps counting in every
reader's client whatever the player is doing.

**Add to queue is its own handler, `musicadd`, and is not `ownerOnly`**, because anybody in the channel may add a
song. The panel's owner having passed the gates says nothing about the person pressing, so `checkMusicControl` in
`checks.ts` applies what `/play` would — pause, blacklist, the `play` switch, the music switch and the DJ roles — on
the press and again on the submit, since a form can sit open while a role changes.

**The now-playing card is drawn once per track and uploaded once.** `musicCard.util.ts` draws it, as a JPEG because
the blurred artwork behind the text is a photograph. `panelMessage` attaches it the first time a message shows the
track, and `rememberCard` reads back the address Discord stored it at, so the five-second refresh refers to that
address rather than sending the picture again. An edit with no `files` leaves a message's attachments alone —
discord.js's `MessagePayload` sends no `attachments` field then, read rather than assumed. A card that cannot be
drawn falls back to the thumbnail layout with `attachments: []`, so no stale picture lingers on the message.

**The re-encode is 160 kbps, and that was measured, not guessed.** Every level but 100% decodes and re-encodes.
Through the real FFmpeg arguments, against a 160 kbps Opus source at the same level, 128 kbps scored 28.1 dB SNR,
160 kbps 31.3 and 256 kbps 31.7; adding `-vbr on -compression_level 10 -application audio` gave a byte-identical
file, so libopus's defaults already are those. 100% remains the only path that loses nothing. **The voice is chosen before the bitrate:** a dubbed video lists
every language at every bitrate, and yt-dlp's `language_preference` (10 for the original, 5 for the default, lower
for a dub) decides first, so a machine-translated track can never win on quality. `bestFirst` breaks a
bitrate tie by yt-dlp's own order, which lists formats worst to best — a stable sort over missing bitrates used to
pick the worst format on offer.

Things that are deliberately **not** there: DisTube and its plugins (the yt-dlp and SoundCloud ones were two
years stale), and Spotify playback. `open.spotify.com` is on yt-dlp's `KnownDRMIE` list beside Disney+; a
Spotify link is refused with an explanation rather than played.

**Autocomplete answers inside three seconds or not at all.** A `/play` search spawns yt-dlp, which regularly
runs past the window Discord keeps the interaction open — and replying after that is `DiscordAPIError[10062]`,
logged as an error with nothing offered to pick. `Suggester` in `musicSearch.util.ts` races the search against
the budget left on **that** interaction, answers a slow one with the literal "search for what I typed" row, and
lets it finish into the cache for the next keystroke; a burst of keystrokes on the same text is one process. Once two
searches are running, a keystroke waits a quarter of a second and is searched only if nothing was typed after it, and no
more than six run at once, since each is up to two processes. The dispatcher notes 10062 at `debug` rather than `error`,
because an expired interaction is somebody typing fast.

A fixed budget was not enough, because it ignores how long the interaction had already been open before the
handler ran. `interactionAge` measures from the snowflake — Discord's clock — **and** from the moment this
process received it, and takes the longer: a host whose clock is behind Discord's reads every interaction as
brand new and searches straight past the window. The snowflake is dropped altogether when the two disagree by
more than the window it is measuring. When nothing is left, the answer is skipped rather than sent, because a
refused request and a log line buy nothing the reader can see.

**Only the newest keystroke is answered.** Discord drops a keystroke's interaction once the next one arrives, so
`Keystrokes` remembers each person's newest interaction and an older search that finishes late stays quiet. An
answer already on its way when the next key lands still meets 10062, which cannot be prevented from this side, so
it is logged at `trace` as one line with its age. **Do not widen `RESPONSE_MARGIN_MS` to chase those.** Raising
it to 1.5 seconds left a Windows host's yt-dlp no time to finish any search, so the menu only ever offered the
literal row. What makes a slow host usable instead is `SearchCache.nearest`: a search that misses the window
answers with the literal row first and the results for the longest earlier text this one extends under it, so
songs appear while somebody is still typing.

**The music system has a switch and a guest list, and `checks.ts` is the gate for both.** `musicsettings` holds
one row per server — `enabled`, and `djRoleIds` — read before every music command and cached exactly like the
prefix. Four things about it are load-bearing:

- **A server with no record is on and open**, so a fresh install plays music without anybody finding a switch.
- **`/music system` is exempt from the gate**, by name, because it is the way back in for a server that turned
  the system off. Renaming the subcommand without `MUSIC_SYSTEM_SUBCOMMAND` would lock that server out, which
  `checks.test.ts` pins against the real `/music` command.
- **Manage Server always reaches the player**, whatever the DJ roles say — a server could otherwise pick a role
  nobody holds and lock itself out. The player's own buttons ask again on each press (`musicGate`), since a panel outlives
  the role it was opened with. The switch is not like that: off is off, for the manager too, because a
  switch that quietly still works for one person is a worse thing to debug. Turning it off also ends what is playing,
  since every control that could stop it is refused from then on.
- **`Subcommand.permissions` exists for this.** `/music` is open to everybody and `/music system` is not, and a
  permission on the whole command would have locked the player to managers. `checkCommand` merges the two lists.

`/music system` takes an autocompleted `action`, and the autocomplete reads the current settings so the rows say
what they will do **and** where things stand — "Turn the music system off (it is on)", "Choose who may use it
(2 roles)". Static choices could not do that. The roles themselves are a pre-ticked role select on the panel
rather than anything typed, which is anti-pattern 19.

**Which services feed `/play` is the owner's choice, bot-wide: both, YouTube only or SoundCloud only.** It is one
row in `botsettings` (keyed `GLOBAL`, cached like the prefix), set from the owner console's control tab through
`PUT /control/music`, and read by `queueRequest` — the one path every request takes, so the panel's Add to queue
obeys it too. There is deliberately **no separate SoundCloud command**; `/play` is the only way in, and the
setting decides what feeds it. Four things about it are load-bearing:

- **`withinSources` runs before yt-dlp is spawned.** A plain search goes wherever the owner points, and a link or
  a `yt:`/`sc:` search naming a switched-off service is refused by name. Turning YouTube off therefore also stops
  every request to YouTube, which is the point on a host YouTube has flagged. Links to any other site are not the
  owner's to switch and are never refused by it.
- **Under "both", a plain search YouTube refuses or finds nothing for is asked of SoundCloud** (`findTracks`), and
  the note on the panel says so. A link is never swapped for a search, because a different song from another
  service is not what was asked for; the refusal points at `sc:` instead. An unavailable video does not fall
  back, because YouTube answered.
- **The typeahead asks both services at once and interleaves them**, each row led by its service
  (`choiceFor(track, labelled)`), so the service survives truncation. `Promise.allSettled` is what keeps SoundCloud's
  songs on screen when YouTube refuses: `Promise.all` loses both, and a test goes red for it.
- **`TrackTypeahead` keeps a cache per set of services**, so switching the setting cannot offer the other service's
  songs for the next five minutes.

**Some SoundCloud uploads are DRM-protected, and they are refused, never decrypted.** yt-dlp raises "This video is
DRM protected" for a track offered only as encrypted streams — read out of `report_drm` in its `extractor/common.py`
— so `classifyProblem` names it (`drm`) and `aboutTheTrack` treats it like an unavailable video: no retry, no
fallback, not held against the service on the status page, and advice rather than a stack. A SoundCloud search
therefore reads `SOUNDCLOUD_SEARCH_DEPTH` results with `--ignore-no-formats-error`, which makes yt-dlp return a
protected result without formats instead of failing the whole search, and plays the first with formats
(`isPlayable`). YouTube searches stay at one result, and a flat typeahead search is left alone because it reads no
formats to judge by.

**Keeping yt-dlp current is the standing cost.** YouTube changes often and yt-dlp's releases follow it. Never pin
yt-dlp, keep `npm run music:setup` re-runnable, and `/music status` reports which binaries the host actually has.
