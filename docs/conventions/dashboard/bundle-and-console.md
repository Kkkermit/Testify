# The browser is handed the minified bundle, and greeted when it looks

**A build ships no source maps.** `build.sourcemap` is `false`: with maps on, DevTools rebuilt the dashboard's whole
`src/` tree, file by file, from the `.map` beside every chunk. `npm run verify:bundle` fails the build on a `.map`
file or a `sourceMappingURL` comment (proved both ways), and `serveDashboard` refuses any `.map` it is asked for,
judged on the resolved file like the owner chunk. The repository is public, so this is tidiness rather than
secrecy — nothing the browser holds is secret, and the boundary stays server-side in `requireGuild`, `requireOwner`
and `reach.ts`.

**A first visit downloads what its page shows.** `vite.config.ts` puts what every visit runs in three files (`react`,
`vendor` and `app`) and what five pages or more share in `common`, so a page is about a dozen files. Three things keep
the rest out of it, and an import undoes any of them without a warning:

- **A module in `dashboard/src` or `shared/src` does nothing as it loads** except declare things; the build leaves out
  whatever a page does not use, so one that has to run something is added to `moduleSideEffects`.
- **A schema is not used in code every page loads.** A shared file holds constants and Zod schemas side by side;
  `pureConstants` lets a page take the one without the other, and Zod is 27 kB compressed that only a page that checks
  something needs.
- **A screen behind a route is lazy**, the sign-in, legal and blocked pages included.

**Zod is told not to probe for `eval`.** The first schema it builds tries `new Function`, which `script-src` refuses
with a violation. `zodWithoutEval` in `vite.config.ts` sets `jitless` inside Zod's own core, so the setting is there
before any schema whichever page asks first; `verify:bundle` fails if it leaves that chunk, and was proved to.

**The console greets, then warns.** `greetTheConsole` in `lib/consoleGreeting.ts` prints a welcome naming the bot, a
pointer to `/bug-report`, and a self-XSS warning: code pasted into DevTools runs with the reader's session and can
change their servers in their name. Three things about it are load-bearing:

- **It waits for i18next's `initialized`**, so a German reader is warned in German rather than in the fallback.
- **`%` is escaped**, because the console reads `%c` and `%s` as format codes and a bot's name is whatever its owner typed.
- **Its labels are filled blocks** in `--color-primary` and `--color-destructive` with white text — pairs
  `contrast.test.ts` already measures — because DevTools has its own light and dark themes that the page cannot see.

It is the one file `no-console` is switched off for.
