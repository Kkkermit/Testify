# Running, testing, verifying

| Command                  | What it does                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `npm run dev`            | Development bot with hot reload                                                        |
| `npm run dev:all`        | Bot and dashboard together — see [the dashboard](dashboard/README.md)                  |
| `npm start`              | Production bot from `dist/`                                                            |
| `npm run build`          | shared → `tsup` to `dist/` → dashboard. `tsc-alias` rewrites `@`s                      |
| **`npm run check`**      | **typecheck → lint → format:check → test. Run before every commit.**                   |
| `npm run typecheck`      | `tsc --noEmit`                                                                         |
| `npm run lint`           | ESLint via `scripts/lintRunner.ts` (errors fail, warnings never do)                    |
| `npm run lint:fix`       | Same, with `--fix`                                                                     |
| `npm run format`         | Prettier write                                                                         |
| `npm test`               | Jest. `-- --watch` reruns what a save affects                                          |
| `npm run test:coverage`  | Jest with the 75/75/75/75 thresholds enforced                                          |
| `npm run docs:commands`  | Regenerate `docs/commands.md`                                                          |
| `npm run i18n:commands`  | Regenerate `assets/locales/commands/en.json`, what translators read                    |
| `npm run docs:images`    | Redraw the card images in `docs/images/bot/` from the real renderers                   |
| `npm run music:setup`    | Fetches yt-dlp into `bin/`, and reports whether FFmpeg is there                        |
| `npm run secret`         | Generate `DASHBOARD_SESSION_SECRET`. `-- --write` puts it in `.env`                    |
| `npm run commit`         | Guided commit wizard (enforces the message format)                                     |
| `npm run release:bump`   | Writes a version into the five files a release bumps                                   |
| `npm run commands:clear` | Deregister all application commands                                                    |
| `npm run db:wipe`        | Destructive. Asks which database, then which collections. `-- --dev` picks development |
| `npm run audit`          | `better-npm-audit --level high`, reading `.nsprc`                                      |

## The verification discipline

`npm run check` passing is **necessary but not sufficient**. A broken loader glob compiles perfectly, passes
every test, and registers nothing. Several real bugs in this repo's history were invisible to the type checker.
So after any change to the loader, the build, file names, or a `define*` contract, also:

**1. Build and smoke-test the loader against the real `dist/`:**

```bash
rm -rf dist && npm run build
cat > loadcheck.cjs <<'EOF'
const { loadEverything } = require("./dist/core/loader.js");
const { Collection } = require("discord.js");
const stub = { commands:new Collection(), prefixCommands:new Collection(), aliases:new Collection(),
 buttons:new Collection(), modals:new Collection(), selects:new Collection(), contextMenus:new Collection(),
 messageHandlers:[], on:()=>stub, once:()=>stub,
 logger:{debug(){},info(){},warn(){},error(){},trace(){}} };
console.log(loadEverything(stub));
console.log("buttons:", [...stub.buttons.keys()].sort().join(", "));
console.log("aliases:", stub.aliases.size);
EOF
node loadcheck.cjs; rm -f loadcheck.cjs
```

Expect counts that match what you expect, and no missing handler. This has caught more real breakage than the
test suite has.

**2. Check `dist/` has no unrewritten aliases.** `tsup` runs with `bundle: false`, so esbuild does **not**
rewrite `@core/…` specifiers; `tsc-alias` does, in `onSuccess`. If that breaks, `dist/` will not start.

```bash
grep -rl 'require("@core\|require("@lib\|require("@commands' dist   # must find nothing
```

`@napi-rs/canvas` and other real scoped packages will still show up in a looser grep — that is fine.

**3. If you touched dependencies, prove a clean install works:**

```bash
rm -rf node_modules && npm ci
```

`npm install` and `npm ci` disagree about lockfiles in ways that only show up in CI. A malformed lockfile once
broke CI with `EUSAGE` while local `npm install` was perfectly happy.

**4. If you added an enforcement test, prove it can fail.** Introduce the violation, watch the test go red,
then revert. A convention test that passes vacuously is worse than none, because it grants false confidence.
