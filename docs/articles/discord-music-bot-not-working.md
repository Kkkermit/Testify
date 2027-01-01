# Discord.js music bot not working

Music is the part of a Discord bot that breaks most often, because it depends on Discord's voice servers and on a website
that changes without notice. Work out which of the two has failed first. They look alike, and the fixes are different.

Checked in January 2027 with `@discordjs/voice` 0.19.2 and Node.js 24.

## Does the bot join the channel?

**If it cannot join, or leaves at once, the problem is the voice connection.** Print what your voice library can use:

```js
import { generateDependencyReport } from "@discordjs/voice";

console.log(generateDependencyReport());
```

| What is missing                    | What to do                                                                                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **DAVE Libraries** has nothing     | Update to `@discordjs/voice` 0.19.1 or newer                                                              |
| Every **Encryption Library** is no | Use a current Node.js, which has `aes-256-gcm` built in                                                   |
| **Opus** and **FFmpeg** not found  | Only needed when the audio has to be converted. Add FFmpeg, and an Opus library if you play anything else |

**Close code `4017` is the first row.** Discord has required end-to-end encrypted voice calls since March 2026, except
in Stage channels. The protocol is called DAVE, and a bot without it is turned away. `@discordjs/voice` has
installed what it needs since 0.19.1. Version 0.19.0 needs `@snazzah/davey` added by hand, and anything older cannot join. [Discord's
documentation](https://docs.discord.com/developers/topics/voice-connections#end-to-end-encryption-dave-protocol)
describes the change.

Also check the plain things: the bot needs **Connect** and **Speak** in that channel, and the `GuildVoiceStates` intent
in the code. Without the intent it never hears that it has joined.

## Does it join and then play nothing?

**Then the problem is the audio.** Play a file from your own disk to be sure. It has to be Opus, not any `.ogg`:
`ffmpeg -i song.mp3 -c:a libopus test.ogg` makes one. `connection` is what `joinVoiceChannel` gave you.

```js
import { createReadStream } from "node:fs";
import { createAudioPlayer, createAudioResource, StreamType } from "@discordjs/voice";

const player = createAudioPlayer();
player.on("error", (error) => console.error(error));
connection.subscribe(player);
player.play(createAudioResource(createReadStream("test.ogg"), { inputType: StreamType.OggOpus }));
```

If you can hear it, your voice code is fine and the download is what fails:

| What you see                                 | Why                                                                                                 | What to do                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `ytdl-core` errors                           | Its last release was in July 2023, and YouTube has changed many times since                         | Use something still updated, such as `yt-dlp`            |
| `HTTP Error 403`                             | Usually a downloader that is out of date                                                            | Update it                                                |
| `Sign in to confirm you're not a bot`        | YouTube does not trust the computer the bot runs on. Hosting companies' addresses are often refused | Play from SoundCloud, or run the bot somewhere else      |
| Every song stops after three to five seconds | The downloader is stuck behind a small buffer, and its connection is dropped                        | Put a large buffer between the downloader and the player |

The last one is the hardest to find. Discord plays in real time, so a downloader that writes straight into the player
spends the song waiting. The pipe between two programs holds about 64 KB, which is a few seconds of music. Testify keeps 16 MB in between, so a
normal song is downloaded once and then played from memory.

## How Testify does it

- `yt-dlp` makes every request, and FFmpeg only converts what it is handed.
- YouTube and SoundCloud both offer Opus, which is what Discord wants. At full volume it is passed on as it is; at any
  other level FFmpeg changes it. Either way the bot needs no Opus library.
- When a site refuses, the player says why in the channel. An `HTTP Error 403` gets one more try. Other refusals get none,
  because asking again makes it worse.
- It never signs in to YouTube, and does nothing to get around a refusal.

The code is in [`src/lib/music`](../../src/lib/music), and
[the design notes](../conventions/decisions/music.md) record what failed on the way. [Add the running bot](../new-here.md)
and type `/play`, or [run your own copy](../setup.md).
