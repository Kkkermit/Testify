---
name: testify-verify
description: Prove a Testify change works before committing, and read CI afterwards. Runs the checks, proves a new test can fail by mutating the code, checks the built dist/ loads, and prints a branch's failing CI jobs with their error lines. Use before every commit, after adding a test, after touching the loader, build, file names or dependencies, and when CI or the nightly fails.
---

# Verifying a Testify change

`docs/conventions/verifying.md` and `docs/conventions/testing.md` are the rules. These scripts do the parts that are
slow to type and easy to get wrong.

## While working

```bash
npx jest tests/path/to/file.test.ts                                  # one bot suite
npx jest --config dashboard/jest.config.ts dashboard/src/features/x  # dashboard tests
npx eslint path/to/file.ts && npx prettier --check path/to/file.ts
```

## Every new test: prove it can fail

```bash
node .claude/skills/testify-verify/scripts/prove-red.mjs <file> "<find>" "<replace>" <test path...>
```

It makes the one change (the text must occur exactly once), runs the tests, always puts the file back, then runs them on
the real code. `Killed` is the proof; `SURVIVED` means the test does not check what you changed, so tighten the test. A
test path under `dashboard/` uses the dashboard's Jest config.

## Before committing

`npm run check` (typecheck → lint → format:check → test, several minutes). Read the `Tests:` and `error(s)` lines, not
just the exit code. **The MongoDB suites skip locally** when no MongoDB can be downloaded, and say so at the start; they
run on CI, where a missing database fails. Say so when a change touches a query.

After changing the loader, the build, a file name or a `define*` contract:

```bash
rm -rf dist && npm run build && node .claude/skills/testify-verify/scripts/dist-check.cjs
```

It loads `dist/` as the bot does and prints the counts (a count that moved without a reason is the bug), and fails on any
tsconfig alias left unrewritten and on a kind that registered nothing. CI's build job runs it too. After touching dependencies:
`rm -rf node_modules && npm ci` (see `testify-dependencies`).

## Reading CI

```bash
node .claude/skills/testify-verify/scripts/ci.mjs status [branch|run-id]   # default: the current branch
node .claude/skills/testify-verify/scripts/ci.mjs wait [branch]            # until the newest commit's runs finish
node .claude/skills/testify-verify/scripts/ci.mjs run nightly.yml [branch] # Snyk runs only in the nightly
```

`status` prints each workflow's latest run, every failed job and step, and the error lines of its log. It uses `gh api`
REST only, which works where `gh pr` and `gh run` (GraphQL) are refused. CI's jobs: Typecheck, lint, format; Tests
(Windows, with MongoDB); Dashboard tests (Windows); Build; Dependency audit. A pull request from a branch here runs
nothing of its own; the push's checks show on it. A nightly started on `main` is cancelled by the scheduled one, so
start it on a branch. A failed nightly opens a `ci-failure` issue: close it with a comment naming the fix once a
scheduled run is green.

Say plainly what could not be verified (live Discord, a real database, another OS).
