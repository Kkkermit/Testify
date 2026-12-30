<div align="center">

# Running Testify in Docker

The bot and a MongoDB, brought up together with one command — the same on Linux, macOS and Windows.

[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](../Dockerfile)
[![Compose](https://img.shields.io/badge/compose-bot_%2B_mongo-2496ED?style=for-the-badge&logo=docker&logoColor=white)](../docker-compose.yml)
[![Base image](https://img.shields.io/badge/base-node_24_bookworm--slim-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)](../Dockerfile)
[![Railway](https://img.shields.io/badge/Railway-works-0B0D0E?style=for-the-badge&logo=railway&logoColor=white)](#hosting-it-somewhere-other-than-your-own-machine)

[Quick start](#quick-start) · [Website and dashboard](#the-website-and-the-dashboard) · [The image](#what-is-in-the-image) ·
[Where to host](#hosting-it-somewhere-other-than-your-own-machine) · [Troubleshooting](#troubleshooting)

</div>

> [!NOTE]
> Docker is an option, not a requirement. Running from source is covered in
> [the setup guide](setup.md), and the bot has no container-only behaviour.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/diagrams/docker-compose-dark.png">
    <img alt="The bot and MongoDB run together under docker compose; the bot talks to Discord over the gateway and to mongo on its own network, and the dashboard is published only on the host's loopback, behind an optional reverse proxy" src="images/diagrams/docker-compose-light.png" width="560">
  </picture>
</p>

## Quick start

```bash
cp .env.example .env     # then fill in DISCORD_TOKEN, DISCORD_CLIENT_ID and DISCORD_OWNER_IDS
docker compose up -d
docker compose logs -f bot
```

Your own links, who runs your copy and the default prefix go in `testify.config.json`, beside `.env`. It is
optional: copy `testify.config.example.json` to start one, and [Make it your own](customising.md) explains each
setting. The compose file mounts the folder it runs from into the container, read-only, and the bot reads the file
from there, so a missing one means the defaults. It mounts the folder rather than the file because Docker,
asked to mount a file that does not exist, creates an empty folder in its place.

Three variables have no sensible default and compose refuses to start without them, naming the one it wants:
`DISCORD_TOKEN`, `DISCORD_CLIENT_ID` and `DISCORD_OWNER_IDS`. Everything else falls back to the same defaults
the bot uses when run from source.

`MONGODB_URI` defaults to the `mongo` service in the compose file, so a fresh clone needs no database of its
own. Point it at Atlas or an existing server, MongoDB 7.0 or newer, if you would rather:

```bash
MONGODB_URI=mongodb+srv://user:password@cluster0.example.mongodb.net/testify
```

To update after pulling new code:

```bash
docker compose build && docker compose up -d
```

### Or run the published image

Every release is built for `amd64` and `arm64` and published as
[`ghcr.io/kkkermit/testify`](https://github.com/Kkkermit/Testify/pkgs/container/testify), so nothing has to be
built on the server, which matters on a Raspberry Pi or a small cloud machine. When the project publishes a copy on
Docker Hub, it carries the same tags, but the compose files use GHCR, which has no anonymous pull limit. With the two compose files
and `.env` beside each other:

```bash
docker compose -f docker-compose.yml -f docker-compose.image.yml up -d
```

Put `testify.config.json` in the same folder if you want one. The image follows the newest release. `TESTIFY_TAG=2.4.0` in `.env` pins one, and updating is the same command after a
`pull`:

```bash
docker compose -f docker-compose.yml -f docker-compose.image.yml pull
docker compose -f docker-compose.yml -f docker-compose.image.yml up -d
```

Data lives in the `mongo-data` volume and survives `docker compose down`, the analytics included when
`SHARDLENS_MONGODB=true` runs them inside the bot. `docker compose down -v` deletes it.

## The website and the dashboard

The website — the landing page, the docs and the source browser — is on by default, here as elsewhere, and needs
nothing set. `SITE_ENABLED=false` turns it off, and then nothing listens at all. It changes nothing while the dashboard
is on, because the dashboard is a part of the website and serves all of it.

The dashboard is off by default here exactly as it is elsewhere. Turning it on takes four variables:

```bash
DASHBOARD_ENABLED=true
DISCORD_CLIENT_SECRET=…            # from the Discord developer portal
DASHBOARD_BASE_URL=https://…       # where a browser reaches it
DASHBOARD_SESSION_SECRET=…         # npm run secret
```

Add `<DASHBOARD_BASE_URL>/api/auth/callback` to your application's OAuth2 redirect URIs, or signing in fails at
Discord's end rather than yours.

> [!IMPORTANT]
> **`DASHBOARD_BIND` is set to `0.0.0.0` in the compose file, and that is not a loosening.** The bot's own default
> is `127.0.0.1`, which inside a container is the _container's_ loopback — a published port would reach nothing at
> all, and the symptom is a connection refused that looks like the bot never started. The container boundary is
> what keeps it private instead: the published port is bound to the host's `127.0.0.1`, so nothing is reachable
> from outside the machine until you put a reverse proxy in front and say so.

When you do put one in front, set `DASHBOARD_TRUST_PROXY=true` — without it every request looks like it comes
from the proxy, and the rate limiter buckets them all together. With it and _no_ proxy, anyone can forge their
own bucket by setting a header, or get somebody else's address blocked as a scanner's. Set it if and only if
something is terminating TLS in front. The bot reads the **last** address in `X-Forwarded-For`, the one the proxy
nearest it added, because a proxy appends to whatever the caller sent. With two proxies in a row, have the
inner one pass on the outer one's view (nginx's `real_ip` module), or every visitor is counted as the outer proxy.

**The bot answers only to the public name in `DASHBOARD_BASE_URL`**, beside addresses, one-word names like a Docker
service's and `.local` or `.internal` ones. Anything else gets `421`, and the log names it once. A proxy that passes
on the visitor's `Host`, or rewrites it to the bot's own address, needs nothing; if the dashboard answers 421 at a
second domain, make that one `DASHBOARD_BASE_URL`. A browser that reaches it under another name gets a page saying so,
and the owner console's Runtime tab lists the first 20 names it was refused under. Start-up warns when
`DASHBOARD_BASE_URL` is a local address while the dashboard listens on the network, or plain `http` on a public name,
since sign-in then breaks for everybody else.

## What is in the image

Three stages. The first installs everything and builds the shared package, the bot and the SPA; the second fetches
yt-dlp; the last keeps only what runs.

- **The dashboard's React tree is not installed at runtime.** It is a build-time dependency: the API serves the
  compiled assets as static files. The runtime install is
  `npm ci --omit=dev --ignore-scripts --workspace @testify/shared --include-workspace-root`.
- **Three font packages are installed for what the cards' own fonts lack.** The bot brings the fonts its rank,
  leaderboard, welcome and casino cards are set in. `fonts-dejavu-core`, `fonts-noto-color-emoji` and
  `fonts-wqy-zenhei` add symbols, emoji and Chinese, Japanese and Korean, and the bot's own copies of those stay out
  of the image.
- **Install scripts are skipped.** `prepare` runs husky, which needs a `.git` the build context does not carry;
  `build:shared` is invoked explicitly instead.
- **FFmpeg and yt-dlp are installed by the image, not by npm.** They have to be: the skipped install scripts
  are exactly what the optional `ffmpeg-static` and `youtube-dl-exec` packages use to fetch their binaries, so
  in a container they would install and stay empty. FFmpeg comes from apt; yt-dlp is downloaded from its newest
  release, the build for the image's own architecture, because Debian's build is far too old to track YouTube. The
  download happens in a stage of its own, so curl never reaches the image, and is checked against the SHA-256 list
  that same release publishes: a binary that does not match fails the build. The build then runs `yt-dlp --version`,
  so one that cannot start fails the image rather than the first `/play`. This adds roughly 100 MB.
- **The first stage runs on the builder's own platform.** Everything it hands on is JavaScript and CSS, so an
  `arm64` image only emulates the last stage, which builds nothing.
- **It runs as the `node` user**, not root.
- **Music writes only to the system's temporary folder, and only a little.** No song is ever saved as a file:
  yt-dlp streams it into memory, up to 16 MB for each server that is playing. A SoundCloud stream arrives in
  pieces, which yt-dlp writes one at a time into a folder of its own under `/tmp` and deletes as each is passed
  on, and the folder goes when the track ends. A folder a crash left behind is removed the next time the bot
  starts. A container run with `read_only: true` needs `tmpfs: /tmp` for that.
- **No secret is baked in.** `.env` is excluded from the build context and configuration arrives through the
  environment, so the image is safe to push to a registry.

The layout of the final image matters: the API resolves the SPA at `../../dashboard/dist` relative to
`dist/api`, so `dist/` and `dashboard/dist/` have to keep their positions beside each other.

## Hosting it somewhere other than your own machine

**It has to be a host that runs a container or a long-lived process.** A Discord bot holds a gateway WebSocket
open for its whole life, and a voice connection on top of that — so anything serverless is structurally out:

| Host                                    | Works | Why                                                                                                      |
| --------------------------------------- | :---: | -------------------------------------------------------------------------------------------------------- |
| Railway, Fly.io, Render, a VPS, Docker  |  Yes  | Long-running container; the Dockerfile brings both binaries                                              |
| Blip Host                               |  Yes  | Paid, and sets it up for you. Builds from source, with music off by default; see [Blip Host](#blip-host) |
| **Vercel, Netlify, Cloudflare Workers** |  No   | Serverless. No persistent socket, and no voice at all                                                    |

On **Railway** and anything else that builds from a `Dockerfile`, point it at this repository and there is
nothing else to do — FFmpeg and yt-dlp are in the image, so `MUSIC_YTDLP_PATH` and `MUSIC_FFMPEG_PATH` stay
blank. If a host builds with Nixpacks instead of the `Dockerfile`, add `ffmpeg` to its packages and set
`MUSIC_YTDLP_PATH` to wherever you put yt-dlp, or force the Dockerfile build.

Vercel is worth being explicit about, because people ask: it can host Discord _HTTP interaction_ endpoints —
webhook-delivered slash commands — but not a gateway client, and a serverless function cannot hold a voice
connection open. There is no configuration that makes this bot run there.

### Your settings on Railway

`.env`'s variables go in the service's **Variables** tab. `testify.config.json` is a file, and Railway has no folder
beside them to put it in, so it gets there one of two ways:

- **As a variable:** add `TESTIFY_CONFIG_JSON` in the **Variables** tab and paste the file's contents in as its value,
  such as `{ "defaultPrefix": "!" }`. It is checked exactly as the file would be, and when it is set no file is read.
  Railway redeploys when a variable changes, so the change takes effect on its own. This works whether Railway builds
  from your fork or runs the published image.
- **Building from your fork:** commit it. It is gitignored so that nobody commits their settings by accident, and
  `git add -f testify.config.json` adds it anyway; once it is tracked, git keeps tracking it. The image copies it to
  `/app`, where the bot looks, so a change is a push and Railway's rebuild.

Without either, the bot runs with the built-in settings, exactly as a copy with no file does.

### Scanners on Railway

Every public address is tried for leaked passwords (`/.env`, `/.git/config`, `/backup.sql`). The bot answers those as
missing and, with `DASHBOARD_TRUST_PROXY=true`, blocks an address that keeps on. To turn them away before they reach the
bot, add a **block** rule for those paths under [Edge Rules](https://docs.railway.com/networking/edge-rules) in the
service's settings. Leave out `/source-code/`, where the website shows this repository's own files.

### MongoDB on Railway

Left alone, MongoDB keeps up to half the host's memory as cache, far more than the bot needs, and logs every connection.
In the MongoDB service's **Settings → Deploy → Custom Start Command**, this keeps the cache to a quarter of a gigabyte
(0.5 or 1 suits a bot in thousands of servers) and leaves those lines out:

```bash
docker-entrypoint.sh mongod --ipv6 --bind_ip ::,0.0.0.0 --setParameter diagnosticDataCollectionEnabled=false --wiredTigerCacheSizeGB 0.25 --quiet
```

It changes nothing stored. `docker-compose.yml` already starts its own MongoDB this way.

### Analytics on Railway

`SHARDLENS_MONGODB=true` runs the Shardlens collector inside the bot service and keeps everything in the bot's own
MongoDB, so a push upgrades both at once and there is no volume to attach. The database must be MongoDB 7.0 or newer,
which Atlas is. [The analytics guide](analytics.md#on-railway) has the rest, and a collector of your own beside the
bot.

### Blip Host

[Blip Host](https://bliphost.com/catalog/testify) is a paid hosting service for Discord bots, and Testify is one of the
bots it can set up for you. You give it your bot's token, and it builds Testify, gives it a MongoDB database and a web
address for the dashboard, and keeps it running. It is a separate service from Testify, run by an independent developer
in the United States, and it opened in December 2026.

What you get:

- Testify set up from its catalogue, or your own bot from GitHub
- A managed MongoDB database, backed up daily, with each backup kept for 7 days
- An `https://<name>.bliphost.app` address for the dashboard, or your own domain on its larger plan
- Updates from this repository applied for you by default, with a backup taken first, and a way back to any of the
  last 10 builds
- A refund within 7 days if it isn't for you

What to check before you pay:

- **It can read your bot's traffic.** Everything your bot sends to and receives from Discord goes through Blip Host's
  proxy, which decrypts it. That includes the bot's token, the messages it sees and the dashboard's sign-in.
  [Its terms](https://bliphost.com/legal/terms) say so, and say the content is not logged or sold, but this is how every
  bot there runs, not an exception.
- **Music is off there by default.**
- **It builds from source, not from the `Dockerfile`,** so the host has no emoji or Chinese, Japanese and Korean fonts
  of its own. The bot brings its own for those, so rank and welcome cards draw them rather than boxes.
- **Memory.** Testify uses about 240 MB just after it starts, before anyone uses it, so pick a plan with room above
  that.
- **A custom domain needs two changes:** the new address as a redirect in the Developer Portal, and
  `DASHBOARD_BASE_URL` set to it. Without the second, dashboard sign-in fails.
- **Its servers are in the United States.**
- **Who to ask:** Blip Host for billing and hosting, and [GitHub issues](https://github.com/Kkkermit/Testify/issues)
  for a bug in Testify itself.

The Blip Host buttons in the README and on testify.lol are affiliate links: Testify's author earns a share of your first
payment if you buy through one. The links on this page carry no referral code.

## The health check

The image carries a `HEALTHCHECK` that runs `dist/healthcheck.js` every 30 seconds. It asks the bot's own
`/api/health` from inside the container and passes only when that answers `ok`: Discord is ready and the database
is connected. A bot that hangs, or one that has lost Discord or MongoDB for three checks in a row, shows as
`unhealthy` in `docker ps` and to anything watching Docker's health status.

Two things about it are worth knowing:

- **With the website and the dashboard both off, it always passes.** `/api/health` only exists while one of them is
  on, so with `SITE_ENABLED=false` and `DASHBOARD_ENABLED=false` there is nothing to ask, and the check reports the
  process being up rather than marking every such install unhealthy for ever.
- **The first two minutes do not count** (`--start-period=2m`). The API starts after `client.login()`, so there is
  nothing on the port while the bot connects to Discord.

Docker records the result but does not act on it. `restart: unless-stopped` restarts a bot whose process ends, not
one marked unhealthy; put something that watches health in front if you want that.

A quiet log is a healthy one: the bot writes a line when something happens, and warns once an hour with `[GATEWAY]` for as
long as it is running but not connected to Discord. To see how it is doing, open the website's status page or the owner console.

## Stopping it

`docker compose stop` sends `SIGTERM`, which the bot handles: it closes the API listener, disconnects from
Discord and closes the database connection before exiting. `init: true` is set so Node is not PID 1 with no one
to reap orphaned processes.

## Troubleshooting

| What you see                                         | What it is                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `required variable DISCORD_TOKEN is missing a value` | No `.env`, or the variable is blank in it                                     |
| Boxes for emoji or Chinese names on cards            | An image of your own left out the font packages in this repo's `Dockerfile`   |
| Dashboard refuses the connection                     | `DASHBOARD_BIND` is `127.0.0.1`; in a container it must be `0.0.0.0`          |
| `The bot is not configured yet`                      | The bot's own validation. It names every problem at once — read them all      |
| Signing in bounces back to the sign-in screen        | The OAuth2 redirect URI does not match `DASHBOARD_BASE_URL`                   |
| Commands do not appear in Discord                    | The client is showing a cached list — reload it with Ctrl+R (Cmd+R on macOS)  |
| `open //./pipe/dockerDesktopLinuxEngine`             | Docker Desktop is not running. Start it and wait for "Engine running"         |
| `HCS_E_HYPERV_NOT_INSTALLED`                         | Windows needs Virtual Machine Platform on and virtualisation on in the BIOS   |
| `401 Unauthorized` fetching `docker/dockerfile:1`    | A stale Docker Hub login. `docker logout`, or sign in again in Docker Desktop |
| `npm ci` … `Missing: … from lock file`               | `npm install` rewrote the lockfile. `git checkout -- package-lock.json`       |
| `Database` fails with `localhost` in the address     | `localhost` is the bot's own container. Remove `MONGODB_URI` to use `mongo`   |
| `Permission denied: '--Frag1.part'` playing music    | yt-dlp cannot write to `/tmp`. On a read-only container, add `tmpfs: /tmp`    |
| `[DATABASE] MongoDB is full`                         | Nothing can be saved. See [below](#when-the-database-is-full)                 |

### When the database is full

Atlas's free cluster holds 512 MB across every database on it, and once that is used it refuses every write: jobs,
saves, the audit trail and the dashboard all fail, while reads still work. The bot says so in one
`[DATABASE] MongoDB is full` line every ten minutes, and members are told it could not save rather than given a bug
reference.

1. In Atlas, open the cluster's **Browse Collections** and compare the sizes. A database you no longer use, such as an
   old bot's or a development one, counts too.
2. Free space. Atlas still lets you delete documents and drop collections while writes are refused.
   - Shardlens's events (`shardlens_interactions`, `shardlens_rest_calls`, `shardlens_gauges`, `shardlens_rollup_1m`)
     are only analytics history. Dropping them loses that history and nothing else; restart the bot afterwards so it
     builds their indexes again. Keep `shardlens_apps`, `shardlens_secrets` and `shardlens_settings`.
   - The bot's own records of what happens, such as the audit trail, insights and status samples, delete themselves
     after a set number of days, so what is left grows with servers and members rather than with time.
3. Keep it from filling again: set `SHARDLENS_RAW_RETENTION_DAYS` so Shardlens keeps single events for fewer days, give
   Shardlens a database of its own ([analytics.md](analytics.md#how-much-room-it-takes)), or move to a paid Atlas tier.

## What has been verified

**The image has been built and run with Docker Desktop on Windows**, and the bot came up in it and served
Discord. Separately, in a Linux sandbox:

- **The build stage runs end to end.** `npm ci --ignore-scripts`, then `build:shared`, `build:bot` and
  `build:dashboard`, and `verify:bundle` reports one copy of React inside the image.
- **The stack starts under compose.** The bot waits for MongoDB's health check, connects to it at `mongo:27017`,
  and loads every command, button and event from the runtime install.
- **The health check runs in the image.** Docker reads it from the image, runs it as the `node` user, reports
  `healthy` against a listener that answers like a ready bot, and fails it with nothing listening; with the website
  and the dashboard both off it passes.
- **The release workflow passes `actionlint`**, and the architecture switch picks `yt-dlp_linux` for `amd64` and
  `yt-dlp_linux_aarch64` for `arm64`, both of which yt-dlp publishes.

Still untested: the health check against a bot really connected to Discord, the published `arm64` image on ARM
hardware, and the base image tag, which is not pinned to a digest.
