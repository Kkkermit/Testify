# What this project is

**Testify v2** — a multi-purpose Discord bot, written as a full TypeScript rewrite of the original JavaScript
bot. discord.js v14, MongoDB via Mongoose, Node ≥ 24.11.

The defining architectural decision: **one command object serves both the slash and the prefix surface.** The
original had two near-duplicate implementations of every command; here a command is written once against the
`CommandInput` contract, and `src/core/prefix.ts` is the only file that knows prefix commands exist. Keep it
that way — it is the reason the rewrite exists.

**How big it is** is counted, not written down: `dist-check.cjs` (in the `testify-verify` skill) prints how many commands,
buttons, actions, events and aliases load from a build, and `docs/commands.md` lists them. The number to watch is
top-level commands, because Discord refuses the whole set past 100.

**The music system was removed and later rebuilt** on a different architecture — see
[the decisions already made](decisions/README.md) before changing it.
