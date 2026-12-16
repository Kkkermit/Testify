# The bot speaks eight languages in its menus and its refusals, and English everywhere else

The dashboard's eight languages — English, German, Spanish, French, Italian, Russian, Dutch and Japanese — reach the
bot in two places. Four things about it are load-bearing:

- **Discord's menus are translated, the names never are.** Every command, subcommand and option description and every
  right-click action's name is registered with Discord's localisations, so a reader whose Discord is in German sees
  German in the slash menu and under **Apps**. Names stay English, because a prefix command and its aliases are typed
  and a name that changed per reader would not be one command. `commandStrings` files each description under a key —
  `warn`, `warn create`, `warn create --reason`, `menu: Warn` — and `npm run i18n:commands` writes them to
  `assets/locales/commands/en.json`, which translators work from. Owner commands are left out; only owners see them.
- **A translation is checked against the bot, not trusted.** `commandLocales.test.ts` fails when `en.json` no longer
  matches the registry, when a language misses or keeps a stale key, when a string passes Discord's 100 characters (32
  for an action's name), or when a code span such as `` `all` `` or `` `/automod list` `` was translated, since those
  are typed as written. Spanish is registered for Spain and Latin America alike (`DISCORD_LOCALES`).
- **The replies every command can give are translated; a command's own replies are not, yet.** `REPLIES` in
  `src/config/replies.ts` holds the gates' refusals, the cooldown, the blacklist notice and the apology with its
  reference, typed `Record<BotLanguage, Record<ReplyKey, string>>` so a language missing a key is a compile error.
  `say(language, key, values)` fills `{name}`; `replies.test.ts` fails on a placeholder or code span a language
  changed. What is filled in is in the reader's language too: `permissionName` reads `PERMISSION_NAMES` in
  `src/config/permissionNames.ts`, and `durationIn` writes a cooldown with `Intl`, so a German refusal never reads
  "manage roles" or "12s". `commandLocales.test.ts` walks every permission a command, subcommand or action declares
  and fails on one a language has no name for. Everything else a command says is still English.
- **The reader's language comes from Discord.** `readerLanguage` takes an interaction's `locale` — the reader's own
  Discord language — and falls back to the server's `preferredLocale`, which is all a prefix command has, then to
  English for any language the bot does not speak. Nothing is stored and nothing is asked.
