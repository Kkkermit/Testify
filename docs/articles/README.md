# How it works

Short write-ups of how parts of Testify are built and why, each with the code it describes. They are also on the
website's docs, under **How it works**.

| Article                                                                                 | What it covers                                                                            |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [Discord bot code that works](discord-bot-code-that-works.md)                           | A small bot to copy, why older bot code stops working, and a complete bot to start from   |
| [TypeScript Discord bot source code to build on](typescript-discord-bot-source-code.md) | Forking Testify, switching off what you don't want, and adding a first command            |
| [How to make a Discord bot with a web dashboard](discord-bot-with-a-web-dashboard.md)   | A whole dashboard in one file, and the mistakes that let the wrong person in              |
| [Discord ticket bot source code](discord-ticket-bot.md)                                 | Private channels, claiming, and transcripts that keep their pictures                      |
| [Discord economy and casino bot source code](discord-casino-and-economy-bot.md)         | Coins that cannot be spent twice, and hands that survive a restart                        |
| [Discord levelling bot source code](discord-levelling-bot.md)                           | XP, role rewards, leaderboards and rank cards                                             |
| [Discord music bot not working](discord-music-bot-not-working.md)                       | Close code `4017`, downloads that fail, and songs that stop                               |
| [Slash and prefix commands from the same code](one-command-two-surfaces.md)             | How every command runs as both `/ban` and `t?ban` from one file                           |
| [The negative number that minted money](a-negative-number-that-minted-money.md)         | A prefix command skipped a bound Discord enforces, and what now holds it on every surface |
| [How the feature switches are built](switching-features-off.md)                         | `DISABLED_FEATURES`, the declaration behind it, and the tests that keep the two in step   |
| [Testing on three operating systems](testing-on-three-operating-systems.md)             | Skipping instead of passing, fixture dates, and the path separator that broke Windows     |
