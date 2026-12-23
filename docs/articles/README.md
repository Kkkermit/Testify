# How it works

Short write-ups of how parts of Testify are built and why, each with the code it describes. They are also on the
website's docs, under **How it works**.

| Article                                                                         | What it covers                                                                            |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [Discord bot code that works](discord-bot-code-that-works.md)                   | A small bot to copy, why older bot code stops working, and a complete bot to start from   |
| [One command, two surfaces](one-command-two-surfaces.md)                        | How every command runs as both `/ban` and `t?ban` from one file                           |
| [The negative number that minted money](a-negative-number-that-minted-money.md) | A prefix command skipped a bound Discord enforces, and what now holds it on every surface |
| [Switching off a whole feature](switching-features-off.md)                      | `DISABLED_FEATURES`, the declaration behind it, and the tests that keep the two in step   |
| [Testing on three operating systems](testing-on-three-operating-systems.md)     | Skipping instead of passing, fixture dates, and the path separator that broke Windows     |
