# What an account earns by itself is worked out in one place, and care is what keeps a pet paying

`hourlyIncome` in `src/lib/economy/income.util.ts` adds up a house, businesses, a pet and bank interest. The hourly job
pays it and `/economy-info account` shows it, so the two cannot disagree. A new source goes there **and** in the
`incomeEarners` query, or the accounts that own only that are never read.

- **A pet pays only while it is fed and walked, counted from its adoption.** A pet never fed has no `lastFed`, and read
  as "not hungry" it would pay for good without any care. `petCondition` is the only reader of a pet's hunger.
- **Interest is capped by the upgrades, never by the balance.** Each upgrade covers another
  `ECONOMY.bankUpgradeCovers`, so the richest account earns a flat sum rather than one that compounds. The bank itself
  has no limit, and adding one would take money from people who already hold it.
- **A part of a coin is paid as a whole one that often.** Rounded down, savings under 2,400 would earn nothing.
- **A job's level is counted from `jobShifts`, not stored**, and a new job starts at none, so the shop asks before a
  change that would lose a level.
- **A tool is kept and has a cooldown.** Used up by one trip, a rod cost 2,500 and brought back 900 at most. Its
  cooldown is in `ECONOMY_COOLDOWNS`, which also stops `/economy delete` from resetting it.
- **None of this is scaled by a server's pay rate**, which covers `/daily`, `/work` and `/beg` ([tuning.md](tuning.md)).
