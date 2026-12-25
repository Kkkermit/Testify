# Data layer

`src/database/models/*.schema.ts` define Mongoose schemas. `src/database/repositories/*.ts` hold every query.
**Commands and handlers use repositories, never models directly.**

Rules:

1. **Money is atomic.** `$inc`, `findOneAndUpdate`, and `debitWallet()` returning a boolean you must check.
   Never read-modify-`save()` a balance — the original could duplicate money that way. A debit below zero would be
   a credit, so `debitWallet` and `debitBank` throw on a negative or non-finite amount before the query. A deposit
   or a withdrawal is one update that moves both sides, and the dashboard's take from a member (`changeMoney`) goes
   through the same conditional debits, so a balance spent since it was read is refused rather than overdrawn.
   **What belongs together on one account is one update.** `claimCooldown` and `claimDailySlot` pay in the update that
   moves the cooldown, and `sell`, behind every purchase (`fillSlot`, `addBusiness`, `buyItem`, `buyTool`,
   `buyBankUpgrade`, a pet's feed through `updatePet`), takes the price in the update that gives the goods, only while
   they still fit. Nothing is refunded there, because nothing can happen by halves. The lottery's `addEntry` guards its
   push with `$ne`, and a unique index holds the one idea that carries its author's pause (`createIdea`), so two
   presses at once can neither pay twice, charge twice nor post twice.
   **Money between two accounts goes in one message to the database.** A single `mongod` has no transactions, so
   `transfer` sends the debit and the credit as one ordered `bulkWrite`, whose credit never runs when the debit cannot,
   and `creditEach` pays a heist's crew or a roulette table the same way. Written one after the other, the database
   going away between the two took the money and gave it to nobody, and the refund failed with it. A new account gets
   the starting wallet and no cooldowns, so `/economy delete` closes one only a day after it opened and once every
   cooldown has run (`closableAt`); closing and opening again while paying an alt once printed money and dailies without
   end.
2. **Debit before you deliver** where the goods are not on the account: a shop role, a lottery ticket and a casino hand
   take the money first, and give it back if the goods are refused.
3. **`getOrCreate*` never returns null.** Use it when absence should mean "start them off"; use `find*` when
   absence is meaningful.
4. **One collection per shape.** Two models sharing a collection with different shapes was the single worst
   finding in the audit of the original.
5. **A feature's settings have their own schema and repository, and leaving a server forgets them.** Each
   repository exports a `purge<Feature>(guildId)`, and `purgeGuild` in `guildRepository.ts` calls every one when
   the bot is removed. A new feature adds its purge there, and a test that writes its settings, calls
   `purgeGuild` and finds nothing left — `guildRepository.test.ts` does it for the smaller settings at once.
   **The levelling, ticket, verification, lottery and giveaway setup is kept on purpose**, with every member record,
   so a server that adds the bot back finds its standings and the setup they hang on; the privacy notice promises
   exactly that (`legal.retentionL2`). Do not add them to `purgeGuild` without changing the notice with them.
   **A field that names a person is listed in `ERASURE`** in `accountRepository.ts`, saying what Delete my data does
   to it; the coverage test fails on a new one that is not (see
   [Delete my data](decisions/delete-my-data.md)).
6. Use `mongodb-memory-server-core` (`tests/helpers/mongo.ts`) when the query itself is under test, and a mocked
   model when it is not.
7. **Mongoose applies defaults on write, not to documents already on disk.** A field added to a schema today does
   not appear on records written yesterday, however `required: true` it is — so the type the schema declares is a
   promise about new writes, not a description of what a `find()` returns. When you add a field, normalise on
   read and type the input for what can actually arrive: `normaliseSettings` in `src/lib/levelling/levelling.util.ts` does
   this, and its `StoredLevelSettings` marks the fields added later as optional. That function is also where the
   levelling system's old single `roleId`/`multiplier` pair is folded into the `boosts` array, so no other file
   knows the old shape existed. **Migrate on read, in one place, with a test per field.**
8. **A setting read on every message or command is cached in a `ReadCache`** (`src/database/readCache.util.ts`):
   the prefix, the blacklist, the casino, music, tuning, toggles, raid, the honeypot, invites, mod mail,
   auto-responders, notices, away notes, levelling, treasure drops, the starboard, voice channels on demand, whether a
   server counts and which channels have a sticky message; so is the status page's month of heartbeats. A repository
   calls `forget` **after** its write, never before, and a read that a write overtook is answered but not kept, so a save
   can never be undone by a slow read putting the old value back. A value that names a person is left out of what is
   kept, or Delete my data has to clear the cache too.
   `isDuplicateKey` and `recordIn` (one record in one server) beside it are the other two helpers every repository
   shares.
9. **Start-up waits up to a minute for every index before it logs in** (`buildIndexes` in
   `src/database/indexes.util.ts`), because a unique index is what stops two first writes at once from making two
   records, and Mongoose says nothing when one fails. The wait has an end because a replica set with a member down
   finishes no index until it is back. The JavaScript bot's records sit in the same collections without a `guildId`, so
   where they refuse a unique index it is built over this version's records alone, by a `$gt` filter, since a lookup
   cannot use a `$type` one. An index that still cannot be built is logged. Taking an index out of a schema leaves it in
   every database that has it, so it also goes in `RETIRED_INDEXES`, which start-up drops.
