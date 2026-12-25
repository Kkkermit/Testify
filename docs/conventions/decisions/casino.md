# The casino takes the stake first, and the picture shows what already happened

`/casino` holds six games: roulette, blackjack, slots, hi-lo, coinflip and dice. It replaced `/gamble` and
`/game blackjack` rather than sitting beside them, which is anti-pattern 21; `t?gamble` and `t?bj` are aliases into
it. Five things about it are load-bearing:

- **The money moves before anything is drawn.** `takeStake` checks the table's limits, then debits with the conditional
  `debitWallet`, so a bet can never overdraw and a limit is refused before a coin moves. Slots, coinflip and dice are
  decided at once, so `playInstant` takes the bet and gives back what it returned in one update, before the reply is
  even deferred, and only after that is the animation rendered. A crash between the payout and the picture, or an
  interaction that expired, costs a picture, never a stake or a win.
- **The animation is replaced by the result, not trusted to stop.** A GIF is written to play once (`repeat: -1`),
  but a client that loops it would spin the wheel for ever, so `playInstant` edits the message to the settled
  still once the animation has had `durationMs` plus `CASINO_TIMING.revealMarginMs` to run. The wheel is static and
  only the ball and the turret move, and `gif.util.ts` sends each frame's unchanged pixels as the transparent slot:
  that is what keeps a 66-frame spin near 180 KB. `encodeAnimation` gives other work a turn between frames, because a
  spin takes a quarter of a second and every server's commands and music share the thread it is drawn on.
- **A card hand lives in the database, not in memory.** `casinohands` holds one row per player per game, with a
  unique index, so two starts cannot both open a hand and the loser is refunded. Every press moves the hand with
  `advanceHand` from the version it read, and a hand is settled by `claimHand`, which deletes it; whoever gets the
  row back is the one who pays, so a double click cannot pay twice. A double down takes its second stake first and
  hands it back if the press loses the race.
- **Nothing a player walks away from is lost.** `settleIdleHands` runs every minute and plays out anything idle past
  `CASINO_TIMING.handIdleMs`: blackjack stands, hi-lo cashes out, and the table message is edited to say so.
- **The odds are real and tested.** Roulette is single-zero; blackjack pays 3 to 2 and stands on every 17; the slot
  machine's exact return is computed over every line it can show and pinned between 94% and 97%; hi-lo pays each
  call's odds less 3% and caps the pot. Change a paytable and `rules.test.ts` says what it did to the edge.

**Roulette is a shared round, and the table waits for its first bet.** `/casino roulette` posts a board anybody in the
channel can bet on, through `buttons/roulette.ts` — a handler that is deliberately **not** `ownerOnly`, and runs
every press through `checkCasinoPlay`. There is a button per outside bet, a **Number…** form that takes one number or
several, chip-size buttons and **Clear mine**. The countdown starts on
the first bet, not on the post: `startClock` sets `closesAt` only while it is null, so only the call that started it
sets the spin's timer, and later bets never push it back. The command asks for no amount: the table opens at
`openingChip` (100, moved inside the server's bet limits) and each player picks their own size from
`ROULETTE_ROUND.chips` or **Other…**. A chip the wallet cannot cover is refused as it is picked, and a bet as it is
pressed, each naming the balance, because the buttons are the same for everybody. Its one option,
`table`, is public by default; a **private** table is still posted in the channel, since the timers edit it through
the channel, but `openTable` refuses every bet but the host's, and its New round carries the host's id so it stays
theirs. Its host also gets **Spin now** once a chip is down: `spinNow` stops the countdown's timer and spins through
the same claim, so a timer that fired anyway would find the round already taken. Every message on the table says
which it is (`accessLine`). The result groups players by where they finished
overall — winners, broke even, losers — so a player whose one winning bet was outweighed by the rest is a loser; each
entry leads with the profit or loss, then the stake, what came back and a line per spot with its odds. Six things about it are load-bearing:

- **A round lives in `rouletterounds`, because stakes leave the wallet as each chip lands.** A press takes the stake
  with `takeStake`, then `addBets` pushes it with the open status, the close and the player's room all in the
  update's filter, so ten presses cannot land eleven bets; a push that fails hands the stake straight back.
- **One spin, one payout.** `claimRound` turns the round from betting to spinning with its pocket in the same update,
  and only the call that gets the round back pays, so a timer and the sweep arriving together cannot both pay. It pays
  before it reads anything else, and the whole table in one message, since nothing pays a round left spinning.
- **A restart cannot strand a stake.** The timer is in memory, so `spinOverdueRounds` runs every minute and spins any
  round still open `overdueMs` past its close.
- **Play again opens a fresh round on the same message**, and a partial unique index on `messageId` for open rounds
  means two presses cannot start two there.
- **Every player's chips are drawn in their own colour** (`SEAT_COLOURS`, in the order they sat down), stacked with
  the spot's total on top. Rows are 72px so a chip can be big enough to read at the width Discord shows it, and
  `chipSpot` keeps each chip inside its own spot — pinned by tests.
- **The wheel and the table are stacked, not side by side**, so neither is shrunk to half the width.
- **The last spins come from settled rounds in the same channel**, newest first (`recentPockets`), drawn as a strip
  of coloured discs above the table and written under it for a screen reader. A round nobody bet on is settled
  with its pocket cleared (`finishRound(id, false)`), so a table that never really spun never shows as a spin.
  `spinRound` reads the history before it settles, so the result puts this spin first without a second query.

**Play again edits the message it sits on** for every game, rather than stacking a new one under the old.

**Every settled game is counted once, after it is paid.** `casinostats` holds one row per server, player and game,
added to with `$inc` and `$max` through `recordCasinoPlays` wherever a game settles — `playInstant`, the blackjack and
hi-lo settlements (a double down counts both stakes) and `spinRound`, one play per roulette player. A press that
loses the race to settle plays nothing, so it records nothing. A win is a play that came out ahead, a push one that
broke even. `/casino stats` reads it with one `$facet` aggregation (`readCasinoStats`) for the whole casino or one
game, with the reader's own record beside the server's; like `/casino settings` it is reachable while the casino is
closed, since it only looks back.

**The switch works like the music system's.** `casinosettings` stores `enabled`, the games switched off (so a game
added later starts open) and the bet limits. `checks.ts` refuses every `/casino` subcommand while the casino is
closed except `/casino settings`, the way back in, and a Play again button passes the same gates through
`checkCasinoPlay`. A hand already dealt may always finish, closed or not, because its stake has already left the
wallet. The dashboard's `/guilds/:id/casino` screen writes through the same `applyCasinoSettings`.

**A settled message leads with what the money did.** `resultHeadline` is its first line, in Discord's largest
type — a win congratulates by the profit, a loss names what it cost — and `container({ accent })` turns the stripe
green, red, or yellow for a bet that came back even. Only a settled message is coloured; a spin or a live hand keeps
the casino's own colour, because nothing has been decided yet.

**Every piece of canvas text goes through `drawText` in `src/lib/canvas/text.util.ts`, never `fillText` with a
family name.** Skia resolves a family through the host, which gave one host a serif board and a Windows host a
blackjack table with grey digits and no letters at all, and it never falls back per character, so a single character
the font lacked — the `ツ` in a name — became a box. `wrapLines` wraps with the same fonts it will draw in.
`text.test.ts` fails on `fillText`, `strokeText`, a `.font =` or `sans-serif` anywhere else in `src`. The helper draws in Inter and Space Grotesk from
`assets/fonts` (OFL, licences beside them) and hands any character they lack to an installed font that has it,
emoji fonts first for pictographs and flags; a missing glyph is recognised by measuring exactly like U+FFFF.
A host built from source rather than the `Dockerfile` often has no emoji or CJK font at all, so `assets/fonts/fallback/`
carries Noto Sans JP, KR and SC and Twemoji, written by `npm run fonts:fallback`: about 2.5 MB in four fonts. Each Noto
font is cut to its country's standard set (JIS X 0208, the Hangul of KS X 1001, GB2312 with Big5's common Traditional
characters) and leaves out what a font before it draws, so no two claim a character. They are asked only after every
installed font has failed, and each is registered the first time a character it holds is drawn, never at start-up. A
rarer character than those sets hold is a box on such a host. `cardFontStatus` says which source each script is drawn
from, for the Runtime tab only: asking at start-up would load the drawing library, about 35 MB. The `Dockerfile`
installs real fonts, so `.dockerignore` leaves the folder out of the image.

**Everything is drawn, nothing is a glyph.** The container ships only DejaVu Sans, which has no card suits worth
using and no star, so suits, slot symbols and the pips are paths. A `★` in a title rendered as a missing-glyph box
and is why the slot machine draws its stars.
