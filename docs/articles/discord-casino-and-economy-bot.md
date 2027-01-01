# Discord economy and casino bot source code

Testify has an economy with jobs, a shop, pets, a lottery and robberies, and a casino with roulette, blackjack, slots,
hi-lo, coinflip and dice. The coins are not real money and cannot be bought. It is written in TypeScript for
discord.js 14 with MongoDB, and is MIT-licensed, so you can read it, copy a piece of it or
[run the whole bot](../setup.md).

Most of the work in a bot like this is not the games. It is making sure two messages sent in the same second cannot
spend the same coins twice.

## Where the code is

| Part                                    | Files                                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Commands                                | [`src/commands/economy`](../../src/commands/economy), [`casino.command.ts`](../../src/commands/casino/casino.command.ts) |
| Wallets, banks, transfers               | [`economyRepository.ts`](../../src/database/repositories/economyRepository.ts)                                           |
| Jobs, shop, pets, lottery, robberies    | [`src/lib/economy`](../../src/lib/economy)                                                                               |
| The rules and odds of each game         | [`src/lib/casino`](../../src/lib/casino)                                                                                 |
| The wheel, cards and reels, as pictures | [`src/lib/canvas`](../../src/lib/canvas)                                                                                 |
| A server's own pay, prices and limits   | `/economy settings`, `/casino settings` and the dashboard                                                                |

## Taking money without overdrawing

The obvious way is to read the balance, check it, and write the new one. Two commands at once both read 100, both
spend 100, and one of them was free. Testify puts the check inside the update, so the database does both in one step:

```ts
return Economy.findOneAndUpdate(
	{ guildId, userId, [field]: { $gte: amount } },
	{ $inc: { ...gains, [field]: (gains[field] ?? 0) - amount } },
	LEAN,
);
```

If the wallet holds less than `amount`, nothing matches, nothing changes, and the answer is `null`. Every purchase and
bet goes through it, and a transfer between two members makes the same check. It also refuses a negative amount, which
[once minted money](a-negative-number-that-minted-money.md).

## The stake leaves first

A bet is taken before its game is shown, and a slot machine, coin or pair of dice is decided and paid in that same
update. Only then does the bot draw the animation. If it crashes halfway through the picture, or Discord gives up on the
reply, the player has lost a picture and not their coins.

## A blackjack hand survives a restart

Hands live in the database, not in memory. Each has a version number, and a button press only counts if the version is
still the one it read:

```ts
const result = await CasinoHand.updateOne(
	{ _id: hand._id, version: hand.version },
	{ $set: changes, $inc: { version: 1 } },
).exec();

return result.modifiedCount === 1;
```

Press **Stand** twice and the second press matches nothing. Settling a hand deletes it, and whoever gets the deleted
row back is the one who pays, so a hand cannot pay twice. If a player walks away, a job plays the hand out after ten
minutes: blackjack stands, hi-lo cashes out.

Roulette is one table that a whole channel can bet on. Its round is stored the same way, and moves from betting to
spinning in one update, so the timer and the clean-up job cannot both pay it.

## The odds are in the code

Roulette has a single zero. Blackjack pays 3 to 2 and the dealer stands on every 17. A coin pays 1.95 times the
stake. The slot machine's return is worked out over every line it can show:

```ts
const chance = (SLOT_WEIGHTS[first] * SLOT_WEIGHTS[second] * SLOT_WEIGHTS[third]) / STRIP_LENGTH ** 3;
total += chance * slotsReturn([first, second, third]);
```

A test keeps that between 94% and 97%, so changing a payout by accident fails the build. The random numbers come from
Node's `crypto.randomInt` rather than `Math.random`.

## Use it

[Add the running bot](../new-here.md) and type `/casino roulette`, or run your own copy and change the odds.
Every command is in the [command list](../commands.md#-economy).
