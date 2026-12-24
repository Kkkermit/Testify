# Decisions already made — do not relitigate

One file per feature or rule, holding what about it is load-bearing. Most points name a bug that already happened.
**Read a feature's file before changing the feature, and change the file in the same commit as the rule.**

| File                                               | What it covers                                                                         |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [layout.md](layout.md)                             | One command object for both surfaces, lowercase folders, no `types/` directory         |
| [leaderboard.md](leaderboard.md)                   | One `/leaderboard`, no pages, its buttons; no command that only forwards to another    |
| [music.md](music.md)                               | yt-dlp and FFmpeg, passthrough, buffering, volume, the live panel, sources, refusals   |
| [warnings.md](warnings.md)                         | Warning steps, `issueWarning`, expiry, kick and ban from the dashboard                 |
| [support.md](support.md)                           | `/ask` and the help desk: articles only, the model picks an id, the leak guard         |
| [casino.md](casino.md)                             | Stakes before pictures, card hands in the database, roulette rounds, odds, stats       |
| [role-menus.md](role-menus.md)                     | What a menu may offer, the grant rule, roles the bot hands out by itself               |
| [reminders.md](reminders.md)                       | Lease and delivery, the DM fallback, unlogged text                                     |
| [ideas.md](ideas.md)                               | The idea board: votes, numbering, staff decisions; not `/suggest`                      |
| [starboard.md](starboard.md)                       | Claiming a repost, no pings, who starred is never kept                                 |
| [right-click-actions.md](right-click-actions.md)   | Warn, Time out, Report message, Add to starboard: gates and the five-per-kind cap      |
| [languages.md](languages.md)                       | Translated menus and shared refusals, `readerLanguage`, `say`                          |
| [temp-voice.md](temp-voice.md)                     | Join to create: only recorded channels are deleted, the sweep                          |
| [auto-responders.md](auto-responders.md)           | Whole-word triggers, scheduled posts with a lease, late posts skipped                  |
| [afk-and-goodbyes.md](afk-and-goodbyes.md)         | Away notes and goodbye messages                                                        |
| [birthdays.md](birthdays.md)                       | Day and month only, one post a year, who is pinged                                     |
| [cases.md](cases.md)                               | `recordCase`, numbering, warnings from before cases existed                            |
| [audit-log.md](audit-log.md)                       | A channel per group or event, who did it, the post's limits and its buttons            |
| [raid-protection.md](raid-protection.md)           | Holds as timeouts, join counting in memory, one alert per spike                        |
| [honeypot.md](honeypot.md)                         | The trap channel: which may be one, the order of a catch, the way back                 |
| [appeals.md](appeals.md)                           | Who can appeal, one open appeal, claiming the decision                                 |
| [modmail.md](modmail.md)                           | One open conversation per person, nothing written is stored, relays                    |
| [tickets.md](tickets.md)                           | Transcripts: the words stay in Discord, who may read and delete one, the file's safety |
| [invites.md](invites.md)                           | Telling which invite was used, counts in memory, the board                             |
| [tuning.md](tuning.md)                             | Pay and XP rates scale the bot's numbers rather than replacing them                    |
| [economy-income.md](economy-income.md)             | What an account earns by itself, job levels, and tools that are kept                   |
| [shop-roles.md](shop-roles.md)                     | Roles for sale: Manage Roles, nothing that moderates, debit then add                   |
| [notices.md](notices.md)                           | The owners' notifications: one mention each, scheduling, readers                       |
| [delete-my-data.md](delete-my-data.md)             | `ERASURE`, what is kept, the three-step command                                        |
| [blacklist.md](blacklist.md)                       | What a blacklisted account may still reach on the dashboard                            |
| [feature-switches.md](feature-switches.md)         | `DISABLED_FEATURES` and `BOT_FEATURES`; also the giveaways manager at start-up         |
| [analytics.md](analytics.md)                       | Shardlens: the collector, audit mode, what leaves the bot, the three keys              |
| [greeting-the-inviter.md](greeting-the-inviter.md) | The one message to whoever adds the bot                                                |

**Global by design.** The blacklist, the user profile, reminders, the notifications' read state and analytics opt-outs
are deliberately not per server. See [multi-guild rules](../multi-guild.md).
