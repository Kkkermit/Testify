# Getting set up

```bash
nvm use                 # or install Node >= 24.11
npm ci                  # ALWAYS ci, never install, unless changing dependencies
npm run setup           # interactive: writes .env
npm run setup -- --dev  # writes .env.development instead
```

**A dependency that runs an install script is named in `allowScripts`** in `package.json`. npm warns about every one
that is not, and its own documentation says such scripts will be blocked by default; add the new package there in
the same change that adds it.

`npm run setup` asks for each value and checks each answer as it is typed, with the bot's own rules where it has one, so
a malformed ID is caught on its own question rather than after the last one. It writes nothing until every question is
answered, so Ctrl+C never leaves half a set-up behind. To do it by hand, copy `.env.example` to
`.env` (or `.env.development.example` to `.env.development`) and fill it in.

**Required env:** `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_OWNER_IDS` (comma-separated), `MONGODB_URI`.
**Optional:** `NODE_ENV`, `LOG_LEVEL`, `DISABLED_FEATURES` (what the bot runs without — see
[switching features off](decisions/feature-switches.md)), `DISCORD_DEV_GUILD_ID`,
the `CHANNEL_*_LOG` channels (error, guild, DM, slash command, prefix command, bug report, suggestion and eval — see
[logging](logging.md)), `SUPPORT_AI_API_KEY` and `SUPPORT_AI_MODEL` (the support assistant's
optional matcher — see [the support assistant](decisions/support.md)),
`SHARDLENS_MONGODB`, `SHARDLENS_PORT`, `SHARDLENS_AUDIT_KEY`, `SHARDLENS_RAW_RETENTION_DAYS` and
`SHARDLENS_SETTINGS_KEY` (analytics in a collector inside the bot, on its MongoDB), or
`SHARDLENS_URL`, `SHARDLENS_INGEST_KEY`, `SHARDLENS_READ_KEY` and `SHARDLENS_ACTIVITY_KEY` (to a collector the owner runs
elsewhere), with the owner console's usage read back from it — see
[analytics](decisions/analytics.md)),
`SITE_ENABLED`, `SITE_GITHUB_TOKEN` and `INDEXNOW_KEY` (the website, on unless switched off, and the key IndexNow
checks — see [the website](dashboard/website.md)), and the `DASHBOARD_*` block — off unless
you want the web dashboard, and covered in [the dashboard](dashboard/README.md).

Then:

```bash
npm run dev     # development bot, hot reload, reads .env.development
npm run build   # compile to dist/
npm start       # production bot from dist/, reads .env
```

> [!WARNING]
> **`npm run dev` must never start the production bot.** It sets `NODE_ENV=development` via `cross-env`, which
> is what makes `loadEnv()` read `.env.development`. This was a real bug once — the script had no `cross-env`,
> so `dev` silently ran production. There is a regression test for it. Do not remove `cross-env`.

Never commit real tokens, snowflakes, database passwords or cluster hostnames. `.gitignore` covers `.env*`
except the `.example` templates. Use `cluster0.example.mongodb.net` in any documentation.
