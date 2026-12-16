# A server tunes its economy and XP by rates, never by rewriting the numbers

`/economy settings`, the **Economy settings** screen and two rows on the Levelling page change one record, `servertuning`:
a pay rate, the starting wallet, whether `/rob` works, an XP rate and the XP cooldown. Three things about it are
load-bearing:

- **The bot's own numbers stay the source; a server only scales them.** A rate is a percentage from `TUNING_RATES`
  and `atRate` applies it, never below one where there was anything to scale, so `/daily`'s streak, a job's pay and a
  boost role's multiplier all keep working on top. `DEFAULT_TUNING` must equal `ECONOMY` and `LEVELLING`, which
  `tuning.test.ts` pins, so a server that tuned nothing plays by the numbers the help articles quote.
- **It is read on every message that earns XP, so it is cached** like the prefix and replaced on every write, and a
  stored value no list offers reads as the default (`tuningOf`), so a hand-edited record cannot hand out 1,000% XP.
- **It asks Manage Server, not Administrator.** It changes rates for everybody rather than one member's balance or
  level, which is what `/give` and the member page's money and level controls ask Administrator for.
