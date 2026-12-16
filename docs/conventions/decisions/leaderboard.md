# One leaderboard command, and no command that only forwards to another

`/leaderboard` serves both the economy and the levelling board as `economy` and `levels` subcommands. There is
deliberately no `/levelling leaderboard` — a second name for the same screen is the overlap this pass removed, not a
convenience.

**Each board is the top ten and nothing else — there are no pages.** The reader's own row is drawn under the ten
when they are further down (`standingOnBoard`, which reads their figures and their rank in one query), and a note
takes its place when they are not ranked at all — except on an empty board, which already says so. The picture's
alt text carries the same facts, since that is all a screen reader gets.

**The money board has buttons; the levels board does not.** One row switches this server and every server, one
switches total, wallet and bank, and each button carries the whole board it leads to plus the owner's id, so
`buttons/leaderboard.ts` needs no state and only the person who asked can press them. The board showing is the
disabled one. **The edit passes `attachments: []` beside the new file** — without it Discord keeps the old picture
and stacks the new one under it, which is why an earlier version had no buttons at all. Every server means every
server the bot is in **now**, passed from `client.guilds.cache` and never named by a request, so a server the bot has
left stops counting with nothing to clean up. Somebody on that board who is not in this server is named through
`client.users.fetch`, and on the dashboard has no member link and no "Left" badge — they never were here.

The same reasoning deleted `/use` (the inventory panel's per-row Use buttons do it better), `/rehome` (now
`/pet rehome`, with `t?rehome` kept as a prefix alias) and `/pet buy` (the shop sells pets with a button; `/pet
rename` covers the one thing `/pet buy` could do that the shop could not), and `/how smart` (a copy of `/fun iq`).
A command whose whole body is
"do what that other command does" should be an alias or a subcommand, not a command.

**`/levelling setup` and `/levelling edit` are the exception, and it is deliberate.** They open the same panel
because the panel shows the current configuration — setting up and changing it are one gesture — and people look
for both names. One line each, delegating to one function; not two implementations.
