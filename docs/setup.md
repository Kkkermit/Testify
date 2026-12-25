# Setting up Testify

This guide takes you from nothing to your own copy of the bot running in your Discord server. It assumes you have never
made a Discord bot before. If you have, the [quick start](../README.md#quick-start) in the README is shorter.

If any word here is new to you, [New here?](new-here.md) explains the terms and the tools.

## Requirements

You need:

- A computer running Windows 10 or 11, macOS or Linux. A Raspberry Pi works with a 64-bit operating system.
- [Node.js](https://nodejs.org) 24.11 or newer, which runs the bot.
- [Git](https://git-scm.com/downloads), which downloads the code.
- A Discord account and a server you can add bots to. A new, empty server of your own is the easiest place to start.
- A MongoDB database, where the bot keeps its data. The free tier of MongoDB Atlas is enough.

### Operating systems

| Operating system        | Works | Notes                                                                      |
| ----------------------- | :---: | -------------------------------------------------------------------------- |
| Windows 10 / 11         |  Yes  | Tested on every push. The scripts work in Command Prompt and PowerShell    |
| macOS                   |  Yes  | Tested every night. Apple Silicon and Intel                                |
| Linux (Ubuntu / Debian) |  Yes  | Tested every night                                                         |
| Linux (Fedora / Arch)   |  Yes  |                                                                            |
| Linux (Alpine)          |  Yes  | Run `apk add --no-cache python3 make g++` first, for the native modules    |
| Raspberry Pi            |  Yes  | Use a 64-bit operating system. The image library only ships arm64 binaries |

### Node.js

| Version        | Works       | Notes                                              |
| -------------- | ----------- | -------------------------------------------------- |
| 22 and older   | No          | `npm ci` warns with `EBADENGINE`                   |
| 24.11 or newer | Recommended | The version in `.nvmrc`, and the only one CI tests |
| 25 and newer   | Allowed     | It installs, but no check here runs on it          |

Check your version with `node -v`. If you need several versions side by side, [nvm](https://github.com/nvm-sh/nvm)
(or [nvm-windows](https://github.com/coreybutler/nvm-windows)) installs them, and `nvm use` in the project folder picks
the right one from `.nvmrc`.

## Step by step

### 1. Install the tools

Install [Node.js](https://nodejs.org) 24, the version the project is tested on, and [Git](https://git-scm.com/downloads). A code editor helps
if you want to read or change the code; [VS Code](https://code.visualstudio.com/download) is free.

Then open a terminal and download the code:

```bash
git clone https://github.com/Kkkermit/Testify.git
cd Testify
npm ci
```

`npm ci` installs the exact versions in `package-lock.json`. It takes a few minutes the first time.

### 2. Create the bot in Discord

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and sign in.
2. Click **New Application**, give it a name and confirm. This name is what the bot will be called.
3. Open the **Bot** tab.
4. Under **Privileged Gateway Intents**, turn on **Server Members Intent** and **Message Content Intent**, then click
   **Save Changes**. The bot can't connect without both. Presence Intent can stay off.
5. Click **Reset Token** and copy the token. Keep it somewhere safe for step 5.

> [!CAUTION]
> The token is the password to your bot. Anyone who has it can control the bot. Never paste it into a chat, a screenshot
> or a commit. If it leaks, click **Reset Token** again straight away; the old one stops working.

### 3. Add the bot to your server

1. In the Developer Portal, open **OAuth2**, then **URL Generator**.
2. Under **Scopes**, tick `bot` and `applications.commands`.
3. Under **Bot Permissions**, tick **Administrator**. That is the simplest choice for a test server of your own.
4. Copy the URL at the bottom, open it in your browser, choose your server and click **Authorise**.

The bot now appears in your server's member list, offline until you start it in step 6.

### 4. Create the database

1. Sign up at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register).
2. Create a free **M0** cluster. Testify needs MongoDB 7.0 or newer.
3. Under **Database Access**, add a database user and save its password.
4. Under **Network Access**, click **Add IP Address** and choose **Allow access from anywhere**.
5. Go back to **Database**, click **Connect**, then **Drivers**, and copy the connection string.
6. In that string, replace `<db_password>`, with its `<` and `>`, with the password from step 3.
7. Name a database after the address: change `.mongodb.net/?` to `.mongodb.net/testify-dev?`. Without a name MongoDB
   uses one called `test`, so a test bot and a real one sharing the string would share their data.

### 5. Write your settings

The bot reads its settings from a file called `.env`. Run the setup script and it writes the file for you:

```bash
npm run setup -- --dev   # writes .env.development, which `npm run dev` reads
```

It asks one question at a time and checks each answer as you type it. You need four things:

| Setting             | Where to find it                                              |
| ------------------- | ------------------------------------------------------------- |
| `DISCORD_TOKEN`     | The token from step 2                                         |
| `DISCORD_CLIENT_ID` | Developer Portal, **General Information**, **Application ID** |
| `DISCORD_OWNER_IDS` | Your own Discord user ID. Separate several with commas        |
| `MONGODB_URI`       | The connection string from step 4                             |

To copy an ID in Discord, turn on **Developer Mode** (User Settings, then **Advanced**), then right-click a user, server
or channel and choose **Copy ID**.

Everything else is optional, and a blank value leaves that part off:

| Setting                 | What it does                                                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DISCORD_DEV_GUILD_ID`  | A test server's ID. Commands are registered there only, so unfinished ones stay off other servers                                                   |
| `LOG_LEVEL`             | How much the terminal shows: `trace`, `debug`, `info` (the default), `warn`, `error` or `fatal`                                                     |
| `DISABLED_FEATURES`     | Features to run without, such as `music,casino`. See [Switching features off](features.md#switching-features-off)                                   |
| `CHANNEL_*_LOG`         | Channels where the bot reports errors, servers it joins and leaves, DMs, commands, bug reports, suggestions and attempts to use owner-only commands |
| `SUPPORT_AI_API_KEY`    | Lets `/ask` use Claude to choose the right help article. Without it, `/ask` searches the articles itself                                            |
| `SHARDLENS_*`           | Usage analytics. See [Analytics](analytics.md)                                                                                                      |
| `SITE_*`, `DASHBOARD_*` | The website and the web dashboard. See [The website and the dashboard](website-and-dashboard.md)                                                    |
| `MUSIC_*_PATH`          | Where to find yt-dlp and FFmpeg, if not in the usual places. See step 7                                                                             |

[`.env.example`](../.env.example) lists every setting with a comment saying what it does. If you would rather write the
file by hand, copy `.env.development.example` to `.env.development` and fill it in.

> [!CAUTION]
> Never share or commit your `.env` files. They hold your bot token and your database password. Git already ignores
> them, so they stay on your computer unless you copy them somewhere yourself.

### 6. Start the bot

```bash
npm run dev
```

The terminal lists each step of start-up as it finishes: settings, database, modules, commands, Discord. Then it shows
the bot's name with its server and member counts. The bot is now online. Type `/help` in your server to try it.

`npm run dev` restarts the bot whenever you save a file. Stop it with Ctrl+C.

If something is wrong, start-up stops at that step and says what to change: a missing setting, a token Discord
refused, the intents left off, or a database it can't reach. [Troubleshooting](faq.md#troubleshooting) covers the
common ones.

### 7. Music

Music needs two programs, yt-dlp and FFmpeg. `npm ci` usually installs both. If music doesn't play, `/music status`
says which one is missing. Run:

```bash
npm run music:setup
```

That downloads yt-dlp into the `bin/` folder and tells you whether FFmpeg was found.

FFmpeg is only needed for the volume control and for the few tracks that aren't in Opus, the audio format Discord uses.
Without it, music still plays at full volume.

Spotify links can't be played: Spotify's audio is protected. Search for the song by name instead.

If YouTube answers "Sign in to confirm you're not a bot", it is refusing the computer the bot runs on. This happens a
lot on cloud hosts. Update yt-dlp with `npm run music:setup`, and if it keeps happening, set `/play` to SoundCloud only
in the owner console's **Control** tab.

## Running the bot for other people

`npm run dev` is for working on the bot. To run the copy your servers use:

```bash
npm run setup     # writes .env, which `npm start` reads
npm run build     # compiles the code into dist/
npm start
```

> [!TIP]
> Make two applications in the Developer Portal: one for testing and one for real use. `.env.development` holds the
> test bot's settings and `.env` the real one's, so testing never touches the bot your servers use or its data.

The computer running it has to stay on. A small VPS, a Raspberry Pi or a host such as Railway all work. Serverless hosts
such as Vercel and Cloudflare Workers can't run a Discord bot, because the bot keeps one connection to Discord open the
whole time. Use something that restarts it after a crash, such as Docker, systemd or pm2.

## Running it in Docker

If you would rather not install Node.js, Docker runs the bot and a MongoDB database together:

```bash
cp .env.example .env     # then fill in DISCORD_TOKEN, DISCORD_CLIENT_ID and DISCORD_OWNER_IDS
docker compose up -d
docker compose logs -f bot
```

Leave `MONGODB_URI` blank: the bot then uses the database in `docker-compose.yml`, whose data is kept in a Docker
volume. An address with `localhost` in it would be the bot's own container.
FFmpeg and yt-dlp are inside the image, so music works with nothing else to install.

Every release is also published as a ready-made image for `amd64` and `arm64` at
[`ghcr.io/kkkermit/testify`](https://github.com/Kkkermit/Testify/pkgs/container/testify). To use it instead of
building your own:

```bash
docker compose -f docker-compose.yml -f docker-compose.image.yml up -d
```

[Hosting](hosting.md) covers the rest: Railway, a reverse proxy for the dashboard, and which hosts can't work.

## Updating to a new version

```bash
git pull
npm ci
npm run build
```

Then restart the bot. Your `.env` files and your database are not touched. Each
[release](https://github.com/Kkkermit/Testify/releases) says if anything needs doing before you update.

## The npm scripts

| Command                     | What it does                                                                     |
| --------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`               | Runs the bot from the source code, restarting when you save a file               |
| `npm run dev:all`           | Runs the bot and the web dashboard together                                      |
| `npm run build`             | Compiles the bot and the dashboard                                               |
| `npm start`                 | Runs the compiled bot                                                            |
| `npm run setup`             | Asks for your settings and writes `.env` (add `-- --dev` for `.env.development`) |
| `npm run check`             | Type check, lint, format check and tests: run it before every commit             |
| `npm test`                  | Runs the tests                                                                   |
| `npm run test:coverage`     | Runs the tests and checks they cover at least 75% of the code                    |
| `npm run lint` / `lint:fix` | Lints the code, and with `:fix` corrects what it can                             |
| `npm run format`            | Formats every file with Prettier                                                 |
| `npm run commit`            | Writes a commit message in the project's format, step by step                    |
| `npm run docs:commands`     | Regenerates `docs/commands.md` from the commands                                 |
| `npm run docs:images`       | Redraws the card images in `docs/images/bot/`                                    |
| `npm run music:setup`       | Downloads yt-dlp into `bin/` and checks for FFmpeg                               |
| `npm run secret`            | Makes a dashboard session secret (`-- --write` puts it in `.env`)                |
| `npm run commands:clear`    | Removes every slash command the bot has registered with Discord                  |
| `npm run db:wipe`           | Asks which database, then which collections to empty. This deletes data          |
| `npm run db:wipe -- --dev`  | The same, for the database in `.env.development`                                 |
| `npm run audit`             | Checks the dependencies for known security problems                              |
