# A host switches a feature off with one setting, and each feature is declared once

`DISABLED_FEATURES=music,casino` runs the bot without them. `BOT_FEATURES` in `shared/src/botFeatures.ts` is the one
place that says what each of the seventeen owns: its commands (or `command subcommand`, for `/leaderboard`, `/give`
and `/reset`, which two features share), buttons, right-click actions, message handlers, events by file name, jobs by
timer name, API routes, dashboard screens, help articles and overview rows. Six things about it are load-bearing:

- **Off is gone, not refused.** `loadEverything(client, off)` never registers what an off feature owns, so
  `publishCommands` hands Discord a list without it, and `/help`, the prefix and the help desk never see it. A command
  left with no subcommand goes too, since its own `run` is only the prefix's fallback. The scripts load with nothing
  off, so `docs/commands.md` and `en.json` always list everything. A command toggle is a different thing: a switch at
  runtime that refuses a command Discord still lists.
- **What arrives anyway is answered.** A button on an old message, or a command Discord's client had cached, gets
  `featureOff` in the reader's language from `interactionCreate` and the prefix handler, rather than silence.
- **The jobs, routes and shared events ask too.** `scheduleJobs` skips an off feature's timers by name;
  `refuseSwitchedOff` answers 404 `feature_off` for every route it declares, whoever asks; `guildMemberAdd` and
  `guildMemberRemove` ask `client.featuresOff` before tracking invites, as `takesAppeals` does before a ban's appeal
  link. The overview, inbox, week, setup checklist, roles page and member page leave out what an off feature would
  show, and the Changes page offers no Put back that its route would refuse.
- **The page learns it from `/api/site`.** `useFeaturesOff` reads `featuresOff` there, and `navigationFor` — so the
  sidebar, quick search, the help page and the access picker — `RequireGuild`, which draws a notice for an off screen
  and asks the API nothing, backups, the boards, the owner console's music card, the landing page and the docs'
  command list (`withoutSwitchedOff`) all follow it.
- **A feature that needs another goes with it.** Casino, lottery and treasure take their money from the economy, so
  `switchedOff` adds them and the start-up log names each. An unknown name fails start-up with the list of real ones.
  The setting names what is off rather than what is on, so a feature added in a later release is on for an install
  that never mentioned it.
- **Nothing is deleted.** Every record an off feature wrote stays, so turning it back on finds the setup where it was,
  and `purgeGuild` and Delete my data still reach every collection.

`tests/core/botFeatures.test.ts` holds the declaration to the bot: every part it names exists, nothing has two owners,
an article only about one feature is listed under it, a part that imports a feature's own `src/lib` folder is declared
under it, switching each feature off removes exactly its parts and nothing else, and every declared route answers 404.
`navigation.test.ts` does the same for screens. Each was proved to go red.

**The giveaways manager starts with the bot.** `discord-giveaways` only ends a giveaway on a timer its manager starts
when something creates it, and only `/giveaway` and its route did, so a giveaway running across a restart never ended
until somebody touched one. The `giveaways` job creates it five seconds after start-up. **It finds a giveaway by
message id in every server**, so `endGiveaway`, `rerollGiveaway` and `deleteGiveaway` take the guild and refuse a
giveaway from another one, and `/giveaway` offers this server's giveaways by prize rather than asking for an id.

**A giveaway Discord refuses sits out most of the package's rounds.** The package retries it every 15 seconds for ever, so
one giveaway in a server the bot had left made four refused calls a minute. `_checkGiveaway` skips it while the bot is out
of the server, and otherwise asks every five minutes until Discord answers. It goes by the message the package holds, never
by the channel cache: an archived thread is not cached, and its giveaway has to end on time.
