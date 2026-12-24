# Config and environment

**`src/config/env.ts` is the only file that reads `process.env`.** Everything else takes `client.env` or a
parameter. The zod schema is the single declaration of every variable, its format (`/^\d{17,20}$/` for Discord
IDs) and its default.

- **Validate once, at startup, and fail with a list** of everything wrong — not one error at a time.
- **Say what to write, in plain words.** `settingProblem` words zod's own messages for both `.env` and
  `testify.config.json`; a rule that needs a better sentence passes it to the check, starting with a verb so that it
  reads on from the variable's name.
- **`SCREAMING_SNAKE`, `DISCORD_` prefix** for Discord-owned values.
- **Blank means absent.** `KEY=` is an empty string, not an absent one; optional settings are meant to be left
  blank, and `withoutBlanks()` handles it.
- **One source of truth for ownership:** `DISCORD_OWNER_IDS`. The original had two competing ones.
- **One list of what is secret:** `secretValues(env)`, which `/eval`, the logs (`hideInLogs`) and the support
  assistant all hide. A variable holding a secret is added to it in the same change, and `env.test.ts` lists them.
- **A dependency that reads a variable of its own is handed it instead.** Shardlens's collector reads
  `SHARDLENS_SETTINGS_KEY` when it is not given one, so the schema declares it, the bot passes it, and `loadEnv`
  deletes it from `process.env` once read; nothing behind the schema can then pick it up.
- **`DASHBOARD_BASE_URL` is a plain web address**: `http` or `https`, with no user name, password, query, fragment
  or character it would have to escape. It is written into every page's canonical link, the sitemap, Discord's
  buttons and the OAuth redirect, so a login put there for a proxy would be published to everybody.
- **The constants modules read zero environment variables.** `constants.ts` / `theme.ts` / `strings.ts` /
  `categories.ts` hold only values identical for every deployment, exported `as const` so `embedColor` is the
  literal `"Blurple"` and not `string`.
- **`theme.colours` is the only place a colour name is written, and every category has its own.** Two
  categories shared Blurple and two more shared Aqua, so for four of the twelve the stripe down the embed said
  nothing — and ten audit handlers each spelled out their own `colour: "Green"`. The audit log now names a
  **tone** (`created`, `restored`, `updated`, `deleted`, `left`, `moderated`) which `auditPost.util.ts` maps to
  `theme.colours`, so its colour language is one table. `tests/config/palette.test.ts` fails on a duplicated
  category colour or on a colour name written outside `src/config/`; both halves were proved able to fail.
- **No committed snowflakes.** Every ID goes through `env.ts`.
- **The bot's name is its Discord username, and nothing sets it.** There is no `BOT_NAME`: a name in `.env` was
  a second place to rename the bot, and it drifted from the one Discord shows. `resolveBotName` in
  `shared/src/brand.ts` takes the username and falls back to `DEFAULT_BOT_NAME` only before Discord has said — the
  only place the word "Testify" is written as a name. The bot calls `botName()` from `@core/brand`, which reads the
  username live, so an embed footer with no client to ask still gets it right. **The name is known before the
  gateway is ready:** while it connects, `botIdentity` reads the bot's own user over REST with the token
  (`client.restName`), so `/api/bot` answers from the start rather than 503-ing the sign-in screen into showing the
  built-in name. The dashboard's strings write `{{bot}}`, which i18next fills from `defaultVariables` and
  `useBot()` updates once the answer lands; the answer is also kept in `localStorage` (`rememberedBotName`, and
  the picture with it — see [the bot's face](dashboard/bot-face.md)), and with nothing remembered the sign-in
  screen shows a placeholder rather than a name the bot may not have. A help
  article writes `{bot}`. `tests/config/brand.test.ts` fails on the name written anywhere else in `src`,
  `shared/src`, `dashboard/src`, the articles or `index.html`.
- **Every variable reaches every way of running the bot.** `tests/config/setupFiles.test.ts` fails on a variable
  missing from either `.env*.example` or from `docker-compose.yml`, where one missing is set in `.env` and
  silently ignored by `docker compose up` — which is exactly how the support key went missing.

Adding a variable: add it to the zod schema, to **both** `.env.example` and `.env.development.example` with a
comment explaining it, and to `scripts/setupQuestions.ts` if it should be prompted for (`scripts/setupEnv.ts` only
asks the questions it holds).

## What makes a copy someone's own is `testify.config.json`, not code and not `.env`

`.env` holds secrets and switches. Everything else that differs between copies and that a reader sees — the
repository the Source code buttons open, the support server, who `/bot info` names, who runs the copy, the default
prefix, whether the bot greets whoever adds it and the paid host the home page links to — is `testify.config.json`, read by `src/config/instance.ts`.
[`docs/customising.md`](../customising.md) is the reader's guide to it. Seven things about it are load-bearing:

- **Every key is optional and the defaults are the original's** (`INSTANCE_DEFAULTS`), so a copy with no file behaves
  as it always did. It sits beside `.env`, one file for `npm run dev` and `npm start` alike, and it is gitignored like
  `.env`; a fork that deploys from git adds it with `git add -f`.
- **It is read once, in `main()` straight after `loadEnv`, and fails start-up with a list**, unknown keys included
  (`z.strictObject`), so a misspelt setting never silently does nothing. `explainStartupFailure` turns an
  `InstanceError` into the same kind of box as a bad `.env`. `TESTIFY_CONFIG_JSON` holds the same JSON for a host with
  nowhere to put a file, such as Railway; when it is set no file is read, and it goes through the same schema and the
  same box, which names the variable. Everything else reads `instanceConfig()`, which is the
  defaults until then — what the tests and the scripts see. **Never read it at import time:** `index.ts` imports
  every module before `main()` runs, so a module-level constant built from it holds the defaults for ever. `FACTS`'s
  `prefix.default` is a getter for exactly that reason.
- **Docker mounts the folder, not the file.** `docker-compose.yml` mounts the folder it runs from at `/app/instance`,
  read-only, and sets `TESTIFY_CONFIG` to the file there. Mounting a file that does not exist makes Docker create a
  folder in its place, and `instanceFile` reads a folder as no file, so the defaults apply either way. **A host that
  builds the `Dockerfile` gets the file in the image:** Railway has nowhere else to put one, so the runtime stage copies
  `testify.config.jso[n]` into `/app` beside `package.json`, because the legacy builder refuses a pattern that is a
  `COPY`'s only source. The published image is built from a checkout without one, so it never carries anybody's.
- **The links live nowhere else.** `theme.ts` no longer holds `author`, `repository` or `supportServer`, and
  `tests/config/instance.test.ts` fails on the original's repository, its support invite or `DEFAULT_PREFIX` written
  anywhere in `src` but `instance.ts`. `projectLinkButtons` draws Source code and Support, leaving Support out when the
  host set `supportServer` to `null`, so nobody is sent to somebody else's.
- **`testify.config.schema.json` is generated** by `npm run config:schema` from the same zod schema, so an editor
  completes and checks the file as it is typed; the suite fails when the two drift. The setup wizard asks its
  questions with the schema's own rules (`instanceFields`) and writes only what was answered.
- **The operator is shown, never assumed.** With `operator` set, the privacy notice and the terms open with a card
  naming them; `contactHref` in `@testify/shared` turns the contact into a link only for an email address or an
  `https` page, which is also all the schema accepts.
- **A paid host is linked only when a copy names one, and always labelled.** The website ships in every copy, so
  `hostingPartner` defaults to `null` and neither the home page nor the sidebar shows anything without it; a referral
  link is never written in `dashboard/`. The README is this repository's own page rather than part of every copy, so it
  carries the project's partner button, with the affiliate note beside each one. When it is set, the link carries
  `rel="sponsored noreferrer"` and the affiliate note sits beside it. A host whose artwork is in
  `dashboard/src/assets/partners/` shows its badge, picked in `partnerArt.ts` by the host the link leads to, so one
  host's badge never appears beside another's name. The files are served by the site itself, so the
  Content-Security-Policy stays as it is.
- **The bot offers the same link, labelled the same way, and only where someone would want their own copy**:
  `/bot info`, `/help`'s first page, the inviter's greeting and the reply to a mention, each with a **Run your own
  copy** button and the affiliate note under it (`partnerLink`, `partnerButton`, `partnerNote` in
  `projectLinks.util.ts`). With the website or dashboard on and a base URL, every placement links to
  `/go/partner?from=<placement>`, which counts the click by placement alone (`partner_click`) and redirects only to
  `hostingPartner.url`, so the address can never be turned into an open redirect. Without a website the button links
  to the partner directly and nothing is counted.

**A server's prefix is stored only when it is not the default.** `prefix.schema.ts` has no default, and `setPrefix`
unsets the field when it is given the default, so changing `defaultPrefix` reaches every server that never chose one.
A record written before this kept `t?` even for a server that only switched prefix commands off; it keeps that until
the prefix panel's Reset, and the guide says so.
