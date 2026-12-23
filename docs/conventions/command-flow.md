# How a command runs, end to end

Worth understanding before changing anything in `core/`.

**Startup** (`src/index.ts`) — the order is load-bearing, and every step of it fixes a real bug in the original:

```ts
async function main(): Promise<void> {
	const env = loadEnv(); // 1. env first, validated, fail-fast
	const logger = createLogger(env.LOG_LEVEL); // 2. then the logger
	const client = new TestifyClient(env, logger);
	handleProcessSignals(client); // registered exactly once
	await connectDatabase({ uri: env.MONGODB_URI, logger });
	const counts = loadEverything(client, client.featuresOff); // registers all but what a switched-off feature owns
	await buildIndexes(logger); // once every model is loaded, and before anything can write
	await publishCommands(client); // AWAITED, before login
	await client.login(env.DISCORD_TOKEN);
}
```

**One process runs every shard.** `TestifyClient` passes `shards: "auto"`, so discord.js asks Discord how many shards
the bot needs and runs them all here. Discord refuses an unsharded bot once it is in 2,500 servers, and keeping every
shard in one process is what lets the dashboard go on reading one live cache; a `ShardingManager` that split them
across processes would take that away.

**The image asks the bot whether it is serving.** `src/healthcheck.ts` is the `Dockerfile`'s `HEALTHCHECK`: it asks
`/api/health` and passes only on `ok`, which needs Discord ready and the database connected. With the website and the
dashboard both off there is no listener to ask, so it passes rather than marking every such install unhealthy.

**Command registration scope** — this is the single-guild vs multi-guild switch:

- `DISCORD_DEV_GUILD_ID` **set** → commands register to that guild only, so a half-built one is not live everywhere.
- `DISCORD_DEV_GUILD_ID` **blank** → commands register globally.

**Neither takes an hour.** Registration is immediate on both paths; it is the Discord _client_ that caches the
list it was last handed, so a command that has not turned up needs a client reload (Ctrl+R, Cmd+R on macOS)
rather than a wait. Do not write the old "up to an hour to propagate" line back into the docs.

**Dispatch:**

- Slash → `events/command/interactionCreate.event.ts` → `checks.ts` gates → `command.run(input, client)`
- Prefix → `events/message/…` → `core/prefix.ts` resolves name or alias → **the same** `command.run`. The prefix matches in
  any case, so `T?help` — what a phone's auto-capitalisation types — runs `t?help`. A prefix run naming no
  subcommand the command has is refused by `checkCommand` in the reader's language, before a cooldown starts. A person,
  channel or role that matches nobody is refused rather than read as left out, and nothing runs in a channel the bot
  cannot answer in: whoever typed it is told in a direct message, at most once a minute there. `/lock` first gives the
  bot its own Send Messages in the channel, so the `t?clear` typed after a lock still runs, and `opensChannel` lets
  `t?unlock` run where a lock made by hand or by an older version left the bot unable to write
- Components → the one `interactionCreate` listener → `client.buttons` registry keyed by the custom-ID prefix →
  `button.run(interaction, { client, action, args })`
- Right-click → the same listener → `client.contextMenus` by name → `checkContextMenu` → `menu.run(interaction, client)`

There is **exactly one** `interactionCreate` listener of the bot's own. The original had 27. Shardlens, when it is on,
adds one of its own that only watches, and is not this rule's concern.
