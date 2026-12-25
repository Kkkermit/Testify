# Testing

`tests/` mirrors `src/`. Tests drop the source suffix (`shopScreen.util.ts` → `shopScreen.test.ts`).
`tests/setup.ts` runs via `setupFilesAfterEnv` and empties every module-level cache between tests, but only in a suite
that loaded the module: loading discord.js and Mongoose just to empty a cache cost most of a second per suite, half of
the whole run. A new cache adds its reset to the list there. Coverage thresholds are **75% statements / lines /
functions / branches**, enforced by `npm run test:coverage` in CI. No git hook runs the tests.

Shared harness in `tests/helpers/` (these are not tests):

- **`mocks.ts`** — `createMockInteraction()`, `createMockMessage()`, `createMockClient()`, `createMockModel()`.
  Every method is already a `jest.fn()`, `overrides` spread last, and the factories are typed so a mock that
  drifts from the real Discord shape is a compile error. `createMockModel` is `hasOwnProperty`-aware so an
  override of `null`/`0`/`false` is honoured rather than falling through to the default.
- **`mongo.ts`** — `mongodb-memory-server-core` setup. The core package runs no install script, so `npm ci` fetches
  no MongoDB; the first test run does, into `~/.cache/mongodb-binaries`, where every later run and checkout finds it.
- **`containers.ts`** — `customIdsOf()`, `buttonsOf()`, `textOf()` for walking a Components V2 tree. A container nests
  sections inside containers and buttons inside sections, so asserting on one means walking it.
- **`apiHarness.ts`** — `ask()` against the real app, and for a route mounted on its own, `withSession()` for the
  context the middleware would set and `answerLikeTheApp()` for the boundary's own error mapping (`asProblem`).

What good tests here look like:

- **Test the pure renderer, not the handler.** That is the whole reason panels are split in two.
- **Name the behaviour, not the implementation** — `"disables Use on an item that cannot be used"`.
- **A comment above a test should explain _why it matters_**, ideally naming the bug it prevents.
- **Cover the degenerate cases**: empty list, page past the end, stale id, zero quantity, someone else's data.
- **Inject randomness** (`useItem(..., roll)`) rather than fighting it.
- **A test must be able to fail.** If you add an enforcement test, prove it goes red.
- **A test earns its place by checking something no other test does.** The suite went from 7,253 tests to 3,469 by
  removing every test that covered no line or branch the rest did not, except a test that pins what coverage cannot
  see: a doc comment naming a bug, an axe check, nobody pinged, an ephemeral reply, a Discord limit, a refusal or a
  security rule. Add the test that covers the new branch rather than a fifth variant of one already there, and put a
  table of cases in one test that names every failing row, not in an `it.each` that is a test per row.
- **Every test runs on Windows, macOS and Linux.** Build an expected path with `join` and `delimiter`, never a POSIX
  literal. A fake binary is a script Node runs, because Windows cannot execute a `#!/bin/sh` file —
  `musicSource.test.ts` shims `spawn` to run a `.cjs` path with `process.execPath`. Pin `process.platform` around a
  branch that acts on the machine, or `devAll.test.ts` would run `taskkill` against a real pid.
- **Every test passes in every time zone and on every day.** A date written out in an expectation is made at 10:00 to
  11:59 UTC, which is the same day from Hawaii to New Zealand, and a record with a fixed date is judged against a fixed
  now, never the real one. The nightly runs in New Zealand's zone on Linux and Newfoundland's on macOS;
  `TZ=America/New_York npm test` tries one here.
- **No test reaches the internet.** `tests/setup.ts` refuses `fetch` to anything but this machine, because walking
  every route once asked GitHub three questions a run.
- **A suite whose dependency is missing must _skip_, not pass.** `describeWithMongo` decides between `describe`
  and `describe.skip` **before the suite is built**, from a database started once in Jest's `globalSetup`. The
  previous shape discovered it in `beforeAll` and returned early from each test instead — so a run without
  MongoDB reported **41 passing tests that asserted nothing**, and a mutation replacing an atomic `$inc` with
  `$set` survived all of them. `tests/core/conventions.test.ts` refuses the early-return pattern, and CI sets
  `REQUIRE_DB_TESTS=1` so a runner that cannot start a database fails rather than going quietly green.
- **The test database never runs MongoDB's TTL sweep.** `mongoGlobal.ts` starts it with `ttlMonitorEnabled=false`,
  because fixtures carry fixed dates: the command run log's are dated 1 August 2026, so they expired on 31 August
  and the sweep, which runs once a minute, deleted them partway through a test on CI. A test checks that an expiry is
  set, never that MongoDB acted on it, and `testDatabase.test.ts` pins the setting.
- **A suite connects through `connectOptions`, which hands the driver Node's `os`.** Driver 7.9 loads `os` with a
  dynamic `import()`, which Jest refuses without `--experimental-vm-modules`; the driver swallows that, sends the
  server empty client metadata, and the server refuses every connection, so all 39 database suites failed on CI after
  the Mongoose 9 upgrade while the bot itself, in plain Node, connected fine. `testDatabase.test.ts` reads the
  handshake from a server that answers nothing, so it runs with no MongoDB and was proved to go red.
- **A worker's database outlives each suite.** Every test starts on emptied collections, but the database is not
  dropped between suites, because dropping it made the next suite build every collection and index again: 464
  collection creations a run instead of 137, and on the Windows runner five suites once timed out together while
  building them.
- **On CI every worker's database is built before the first suite.** Building collections during the run still
  stalled the shared server: one `deleteMany` on a single collection outlasted its 20-second hook while two other
  workers built theirs. So when Jest knows it is on CI (`globalConfig.ci`, which the `CI` variable sets),
  `mongoGlobal.ts` runs `buildTestDatabases.ts` under tsx — the schemas import `@config` aliases, which Node alone
  cannot resolve there — and it creates every model's collection and indexes in each worker's database, one database
  at a time: over 200 collections before the run, none during it, about 3 seconds on Linux. A local run builds lazily, so
  one test file pays for one collection rather than for every worker's. A builder that fails is fatal under
  `REQUIRE_DB_TESTS`, since the run would quietly be back to stalling, and a warning elsewhere. The emptying hook has
  the setup hook's 60 seconds, because a stall on the shared server is not the suite's doing.

**Mutation is how you find a test that cannot fail.** Coverage says a line ran, never that anything checked it.
Changing one operator and re-running the suite that should care is the only cheap proof: it is what found the
`$inc` gap above, and it cleared `checks.ts`, `csrf.ts`, the `returnTo` schema and the command runner's
allowlist in the same pass.

> [!NOTE]
> When a test disagrees with the code, **the code is not automatically wrong.** Three times in this repo's
> history the test was the thing at fault: `humanisePermission` lowercases deliberately,
> `buildSlashCommand` does not reorder required options, and pets deliberately cost more to feed than they earn.
> Read the code and decide which is right before changing either.
