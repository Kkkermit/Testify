---
id: music
title: Playing music
topic: music
keywords: music, play, song, songs, youtube, soundcloud, player, voice, listen, play music, spotify, playlist, explainer
questions: How do I play music? | How do I play a song from YouTube? | Can I use Spotify links?
commands: play, music
related: music-queue, music-access, music-not-playing
featured: true
---
### Playing something
1. Join a voice channel.
2. Run `/play` with a YouTube or SoundCloud link, or just a search.
3. The bot joins your channel and starts playing. Anything added while a song plays joins the queue, and anything added after the queue has finished plays straight away.

Add `next` to `/play` to put a track straight after the current one. A playlist link adds its tracks, up to the first 100.

### The player
The bot posts a player panel with the track's artwork, which updates while the track plays and has buttons for the common controls. `/music` has the rest.
- **Add to queue** opens a box for a link or a search. Anybody allowed to use the music system can press it, not only the person who started the player.

### What works
- **YouTube** and **SoundCloud** links and searches. While you type, `/play` suggests songs from both, each marked with where it is from.
- Put `yt:` or `sc:` before a search to use just one of them.
- If YouTube will not answer, a search is tried on SoundCloud instead, and the player says so.
- The bot's owner can limit the bot to one of the two. `/music status` says which it is using.
- **Spotify links are refused**, because Spotify's audio is protected. Search for the track by name instead.

> **Tip:** You need to be in the same voice channel as the bot to control it.
