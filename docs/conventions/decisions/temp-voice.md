# Join to create deletes only what it made

`/temp-voice` and the **Join to create** screen pick a lobby, or make one, and say what each new channel is called,
where it goes and how many it holds. Four things about it are load-bearing:

- **Only a channel in `tempvoicechannels` is ever deleted.** `closeIfEmpty` asks the record first, so a lobby, or
  any voice channel somebody made by hand, is never touched however empty it is.
- **One channel per member, and a pause between them.** Somebody who already has one is moved back into it, and
  `MAKE_PAUSE_MS` is keyed `guildId:userId`, so hopping in and out of the lobby cannot fill a server.
- **A new channel is made with no overwrites**, so it takes its category's; the owner's Manage Channels is added
  after, and needs the bot's Manage Roles, so it fails quietly rather than failing the channel.
- **A restart cannot strand a channel.** `tempVoiceSweep` runs thirty seconds after start-up and every ten minutes,
  deleting recorded channels that emptied while the bot was away and forgetting those Discord no longer has.
  Tidying runs while the bot is paused; making does not.
