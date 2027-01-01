# Discord levelling bot source code with rank cards

Testify gives members XP for talking, tells the channel when somebody levels up, hands out roles at the levels you
choose, and draws a rank card for `/rank`. It is TypeScript for discord.js 14 with MongoDB, MIT-licensed, and small
enough to read in one sitting.

Turn it on with `/levelling setup`, or on the dashboard's **Levelling** screen.

## Where the code is

| Part                                      | File                                                                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What happens on each message              | [`levelling.event.ts`](../../src/events/message/levelling.event.ts)                                                                                        |
| Adding XP, ranks and the leaderboard      | [`levelRepository.ts`](../../src/database/repositories/levelRepository.ts)                                                                                 |
| Boosts, role rewards and ignored channels | [`levelling.util.ts`](../../src/lib/levelling/levelling.util.ts)                                                                                           |
| The rank card                             | [`rankCard.util.ts`](../../src/lib/canvas/rankCard.util.ts)                                                                                                |
| The commands                              | [`levellingSystem.command.ts`](../../src/commands/levelling/levellingSystem.command.ts), [`rank.command.ts`](../../src/commands/levelling/rank.command.ts) |

## The maths

A message earns between 5 and 15 XP, at most once a minute. Level _n_ needs _n_² × 100 XP in total, so level 1 takes
100, level 5 takes 2,500 and level 10 takes 10,000. A server can change the rate and the wait.

## Counting XP once

Somebody pastes ten messages in a second. If the bot reads the time of the last message, decides, and then writes, all
ten can pass. Testify puts the wait inside the update, so only the first one matches:

```ts
UserLevel.findOneAndUpdate(
	{ guildId, userId, $or: [{ lastMessageAt: null }, { lastMessageAt: { $lte: threshold } }] },
	{ $inc: { xp: amount }, $set: { lastMessageAt: new Date() } },
	LEAN,
);
```

Adding `upsert: true` there looks like a tidy way to create new members. It is a trap: every message sent during the
wait matches nothing, so MongoDB tries to insert a second row, the unique index refuses it, and the database logs a
warning each time. Testify adds a missing member in a separate step.

## A leaderboard that does not repeat people

Sort by level and XP alone and members who tie have no fixed order, so somebody can be on page one and page two. The
sort ends with the row's own `_id`, which never ties:

```ts
.sort({ level: -1, xp: -1, _id: 1 })
```

## Boosts and rewards

If a member has two boosted roles, the higher one counts, not both multiplied together. Role rewards can stack, or each
can replace the one before. The functions that decide this know nothing about Discord or the database, so they are easy
to test and to reuse in your own bot.

The rank card is drawn with `@napi-rs/canvas`, which installs without a compiler on Windows, macOS and Linux. Names in
Japanese, Korean, Chinese and emoji need fonts a server often lacks, so Testify
[brings its own](../../src/lib/canvas/text.util.ts).

## Use it

[Add the running bot](../new-here.md), or [run your own copy](../setup.md). A server that wants only levels can switch the
other commands off.
