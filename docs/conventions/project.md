# What this project is

**Testify v2** — a multi-purpose Discord bot, written as a full TypeScript rewrite of the original JavaScript
bot. discord.js v14, MongoDB via Mongoose, Node ≥ 24.11.

The defining architectural decision: **one command object serves both the slash and the prefix surface.** The
original had two near-duplicate implementations of every command; here a command is written once against the
`CommandInput` contract, and `src/core/prefix.ts` is the only file that knows prefix commands exist. Keep it
that way — it is the reason the rewrite exists.

Current size (verify with the commands in [running, testing and verifying](verifying.md) rather than trusting these
numbers, which drift):

| Thing                | Count                             |
| -------------------- | --------------------------------- |
| Commands             | 98, across 14 categories          |
| Command files        | 119 (incl. folded-in subcommands) |
| Subcommands          | 158                               |
| Prefix aliases       | 107                               |
| Button handlers      | 55                                |
| Right-click actions  | 4                                 |
| Events               | 53, in 6 groups                   |
| `src/lib` helpers    | 241, in 35 domain folders         |
| Schemas/repositories | 51 / 52                           |
| Scheduled jobs       | 11                                |
| Switchable features  | 17                                |
| Tests                | 4,283 across 614 suites           |

**The music system was removed and later rebuilt** on a different architecture — see
[the decisions already made](decisions/README.md) before changing it.
