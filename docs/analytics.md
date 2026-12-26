<div align="center">

# Analytics with Shardlens

Which commands run, how they end and how long they take, read back in the owner console. Off until you switch it
on, and one setting when you do.

[![Shardlens](https://img.shields.io/badge/Shardlens-1.4-8b5cf6?style=for-the-badge)](https://github.com/Kkkermit/Shardlens)
[![Off by default](https://img.shields.io/badge/default-off-6b7280?style=for-the-badge)](#choose-how-to-run-it)
[![Railway](https://img.shields.io/badge/Railway-works-0B0D0E?style=for-the-badge&logo=railway&logoColor=white)](#on-railway)

[Choose](#choose-how-to-run-it) · [Inside the bot](#inside-the-bot) · [A collector you run](#a-collector-you-run) ·
[Railway](#on-railway) · [Checking it works](#checking-it-works) · [Trying it out](#trying-it-out)

</div>

The bot counts through [Shardlens](https://github.com/Kkkermit/Shardlens), analytics you run yourself: a collector
keeps the figures, and the owner console's **Usage** tab reads them back. It counts which commands, buttons and forms
ran, how they ended and how long they took, the servers the bot joins and leaves, and the bot's own health. It never
reads message text, and an option's value is counted only when it is one of the command's fixed choices. Only the
bot's owners see any of it. What it keeps, and for how long, is in the dashboard's privacy notice.

With nothing set, nothing is attached and nothing is sent, and no setting here can stop the bot starting: a wrong one
is a warning in the log, and the bot runs without analytics.

A refusal the bot explains to the person who ran the command, such as having no account yet, counts as a run rather
than a failure, so the failures it shows are the bot's own.

**Upgrading from a version that counted for itself.** Before Shardlens, the bot counted commands and dashboard screens
in its own database, and those counts expire 90 days after they were made. Until they have, the Usage tab adds them to
its figures and says how many runs it added, so switching Shardlens on does not start the console from nothing. Who ran
what before Shardlens is not carried over: it stays in the bot's database for its last 30 days and goes with it.

## Choose how to run it

|                     | Inside the bot                                      | A collector you run                                |
| ------------------- | --------------------------------------------------- | -------------------------------------------------- |
| To set up           | `SHARDLENS_MONGODB=true`                            | A collector, a PostgreSQL and four settings        |
| Who ran what        | Add `SHARDLENS_AUDIT_KEY`                           | Audit mode on the collector, and an activity key   |
| Where the data is   | The bot's own MongoDB, in collections `shardlens_…` | The collector's own database                       |
| To upgrade          | Comes with the bot's own dependencies               | Pull the collector's new image                     |
| Shardlens dashboard | `npx shardlens dashboard` in the bot's folder       | At the collector's own address                     |
| Suits               | Every bot whose MongoDB is 7.0 or newer             | Bigger bots, or a dashboard others open on the web |
| Costs               | Space in the bot's database                         | A second service and a database                    |

Start inside the bot. Moving to a collector of your own later starts its history afresh, since Shardlens does not move
figures between MongoDB and PostgreSQL.

## Inside the bot

The Shardlens collector runs in the bot's own process and keeps everything in the MongoDB the bot already uses, so
there is no second service, no folder to keep and no volume to pay for, and the history survives every redeploy. Its
keys are made on its first start and kept in the same database.

1. Set `SHARDLENS_MONGODB=true` in `.env` (or answer **Inside the bot** in `npm run setup`).
2. For who ran what, set `SHARDLENS_AUDIT_KEY` to 32 random bytes: `openssl rand -base64 32`. Keep a copy somewhere
   safe; the names it has recorded cannot be read without it, and it is never kept in the database. Leave it blank to
   keep everybody hashed.
3. Optionally, set `SHARDLENS_RAW_RETENTION_DAYS` to keep single events for fewer days: see
   [how long it keeps them](#how-long-it-keeps-them).
4. Restart the bot. The start-up list's **Analytics** line says Shardlens is on the bot's MongoDB, and **Usage → Setup**
   in the owner console ticks each step.

**It needs MongoDB 7.0 or newer.** Atlas runs 8.0, its free tier included, and `docker-compose.yml` runs 8.

**Where it is kept.** Every collection it adds starts `shardlens_`, in the database `MONGODB_URI` names, or in one
called `shardlens` when it names none. Nothing of the bot's own is touched. It opens at most 10 connections of its own
to the database. To remove it, switch it off and drop the `shardlens_` collections. The webhook addresses of the
alerts and reports set up in Shardlens's own dashboard are encrypted with a key the collector keeps in the same
database; to keep that key apart, set `SHARDLENS_SETTINGS_KEY` to 32 random bytes (`openssl rand -base64 32`) before
adding them, or save them again afterwards.

**Its own dashboard** answers on `http://127.0.0.1:8080`, from the bot's machine only, which is where the owner
console reads every figure; `SHARDLENS_PORT` moves it, to a port from 1024 up. On the website's own port it moves itself one along and says so
at start-up, since it starts first and would otherwise leave the website none. To open Shardlens's own pages, for its settings, alerts and
reports, run this in the bot's folder on any computer whose `.env` has the bot's `MONGODB_URI`, and open the one-time
link it prints:

```bash
npx shardlens dashboard --port 8081
```

Add `--app-id <application ID>` when a development and a production bot share one database. To open it on the web
instead, run Shardlens's collector image anywhere with `DATABASE_URL` set to the same connection string; the bot keeps
writing its own events, and the image serves the dashboard.

**Upgrading** is upgrading the bot. `@shardlens/collector` is one of its dependencies, so a release that moves it ships
the new collector, which updates its collections as it starts. A Shardlens collector image on the same database is
upgraded with it.

**Upgrading to 1.4 is one-way.** The first 1.4 start rewrites the counts already stored in a smaller layout before
analytics start, and the bot waits for that before it logs in to Discord: under a second for about 11,000 of them on a
local MongoDB, longer for a large database. After that, a 1.3 collector on the same database (the bot rolled back, an
older bot or a development copy, or an old `npx shardlens dashboard`) reads latency percentiles wrongly, and if it
runs its rollup job it corrupts the hourly and daily totals, which 1.4 does not repair. So back up the database
before the first 1.4 start (on Railway, a manual backup of the database's volume), never run 1.3 against it
afterwards, and close any `npx shardlens dashboard` left open from before.

### How long it keeps them

Single events (each command, REST call and event the bot counts) are kept 35 days unless you choose otherwise. Samples
of memory, ping and cache sizes are kept as long, up to 30 days. Counts by hour and day are kept regardless, so
long-range charts and totals do not change with it. The dashboard's screens and servers in the owner console are read
from single events, so they reach back only as far as those are kept: 90 covers the console's longest window.

To choose, set `SHARDLENS_RAW_RETENTION_DAYS` to a whole number of days from 7 to 90 and restart the bot. Fewer days
take less room, and fewer deletes. The bot hands the number to the collector at every start, so it wins over
Shardlens's own **Settings → General**, which then shows the number but cannot change it; a change made in
`npx shardlens dashboard` lasts only until the bot next starts. Left blank, that page decides, at 35 days until it is
changed there. A value outside 7 to 90 is one `[SHARDLENS]` warning at start-up, and the page decides as if it were
blank. The number is saved with the bot's record in Shardlens, so removing the variable later keeps the last value
rather than going back to 35; the page can change it again once the variable is gone. The setting is for the collector inside the bot: [a collector you run](#a-collector-you-run) takes it in its
own `.env`.

### How much room it takes

Shardlens 1.4 keeps its counts by minute, hour and day in about half the room 1.3 did, and makes about a third of the
database operations 1.3 made. Shardlens's own measurement of a bot running about 1,000 commands a day came to about
125 MB after the first month, 46 MB of it gauges sampled once a minute; counts by hour then add about 20 MB a month
until they reach back 13 months, near 360 MB, and level off. A bot in many more servers stores more. Atlas's free
512 MB is shared with the bot's own data, so a busy bot there wants fewer days kept, or a database of its own.

Shardlens 1.5 writes only what changed. Its own measurement of a bot in 85 servers that nobody was using fell from 76
database operations and 47 writes a minute to 11 and 2.

Inside the bot, the SDK sends what it has counted every 10 seconds, and samples memory, the event loop and cache sizes
every 5 minutes, which Shardlens measured at about 21 MB a month instead of 46. The owner console reads those by the
day, so nothing it shows needs them sooner. Each shard's ping still goes once a minute, so a quiet shard is never
taken for a down one. A collector you run elsewhere keeps the SDK's own pace: it sends every 5 seconds and samples
gauges every 30.

## A collector you run

For a bot past a few hundred servers, or a Shardlens dashboard others reach on the web, run the collector on its own.
Shardlens's CLI writes the whole deployment, Caddy for HTTPS and PostgreSQL included:

```bash
npx shardlens init --domain stats.example.com --app-id <your application ID> --identify-users
cd shardlens && docker compose up -d
```

`--identify-users` makes the audit key, so who ran what can be switched on. Then, in the bot's `.env`:

| Setting                  | From                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `SHARDLENS_URL`          | The `bot.env` that `init` wrote                                                             |
| `SHARDLENS_INGEST_KEY`   | The same `bot.env`                                                                          |
| `SHARDLENS_READ_KEY`     | `SHARDLENS_READ_KEY` in the collector's `.env`                                              |
| `SHARDLENS_ACTIVITY_KEY` | `npx shardlens keys --scope activity`, set on the collector too, or its Settings → API keys |

Turn on audit mode in the collector's **Settings → User identity**, or with `SHARDLENS_MODE=audit` in its `.env`. To
keep single events for fewer days, set `SHARDLENS_RAW_RETENTION_DAYS` in the collector's `.env`, not the bot's.
`npx shardlens doctor`, run in the bot's folder, checks the address and the ingest key from outside the bot.

**Upgrading:** in the collector's folder, `docker compose pull && docker compose up -d`. Its image follows the `:1`
tag, so that brings in every 1.x release. Back up its database first; Shardlens's own upgrading guide has the rest.

## On Railway

**Inside the bot** is the simple path on Railway, because there is no second service to keep in step and nothing to
store but the bot's own database:

1. In the bot service's **Variables**, set `SHARDLENS_MONGODB=true`, `SHARDLENS_AUDIT_KEY` for who ran what, and
   `SHARDLENS_RAW_RETENTION_DAYS` to keep fewer days.
2. Check the bot's MongoDB is 7.0 or newer. Atlas is, its free tier included.

There is no volume to attach. A push deploys the bot, and with it the collector, so an upgrade needs nothing more. The
Shardlens dashboard answers inside the container only; the owner console is where you read the figures, and
`npx shardlens dashboard` on your own computer opens Shardlens's pages.

**A collector of your own on Railway** follows Shardlens's own
[Railway guide](https://github.com/Kkkermit/Shardlens/blob/main/apps/docs/src/content/docs/self-hosting/railway.mdx):
a service built from a fork of Shardlens, a Railway PostgreSQL and its variables. Add `SHARDLENS_AUDIT_KEY` and
`SHARDLENS_ACTIVITY_KEY` there for who ran what. In the bot service, point at it with Railway's references, so each
key is written once:

```text
SHARDLENS_URL=https://${{Shardlens.RAILWAY_PUBLIC_DOMAIN}}
SHARDLENS_INGEST_KEY=${{Shardlens.SHARDLENS_INGEST_KEY}}
SHARDLENS_READ_KEY=${{Shardlens.SHARDLENS_READ_KEY}}
SHARDLENS_ACTIVITY_KEY=${{Shardlens.SHARDLENS_ACTIVITY_KEY}}
```

`Shardlens` is the collector service's name. Use its public HTTPS address, not Railway's private network: Shardlens
sends keys only over HTTPS, or plain HTTP to the same machine, so a `.railway.internal` address turns it off. To
upgrade that collector, sync your fork; Railway rebuilds on the push.

## Checking it works

- **Usage → Setup** in the owner console lists every step, ticked or with what to change: audit mode, the audit key,
  the activity key, events arriving and the bot's report of itself.
- **Runtime → Shardlens analytics** says where the bot sends, what is waiting and the last problem, with **Send now**.
- `/shardlens status` says the same in Discord, to the bot's owners only.

## Trying it out

- **The console without a bot:** `npm run dashboard:fixtures` opens the dashboard on sample figures, signed in as an
  owner, so every Usage section can be looked at before anything is set up.
- **For real, on your machine:** set `SHARDLENS_MONGODB=true` in `.env.development`, run `npm run dev:all`, run a
  few commands in your test server, and open the owner console's **Usage** tab. The collector counts every minute,
  so figures appear within a couple of minutes.
- **Switching it off:** leave every `SHARDLENS_` setting blank and restart. The `shardlens_` collections stay where
  they were, so switching it back on finds them again.
