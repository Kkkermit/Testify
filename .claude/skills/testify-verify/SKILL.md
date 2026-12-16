---
name: testify-verify
description: How to prove a change to the Testify repository works before committing it, and how to read CI afterwards. Covers npm run check, running one test file, the MongoDB suites that skip locally, the loader smoke test against dist/, the unrewritten-alias grep, a clean npm ci, proving a new test can fail by mutating the code, and reading GitHub Actions runs, jobs and logs through gh api. Use before every commit, after changing the loader, the build, file names or a define* contract, after touching dependencies, when a test was added, and when CI or the nightly fails.
---

# Verifying a Testify change

AGENTS.md §3 ("The verification discipline") and §17 are the rules. This is the order to run them in and the
commands that are easy to get wrong.

**`npm run check` passing is necessary, not sufficient.** A broken loader glob type-checks, passes every test and
registers nothing. Say plainly what you could not verify (live Discord, a real database, another OS) rather than
presenting a plausible fix as a proven one.

## 1. While working

```bash
npx jest tests/path/to/file.test.ts            # one bot suite
npx jest --config dashboard/jest.config.ts dashboard/src/features/x   # dashboard tests
npx eslint path/to/file.ts                     # one file's lint
npx prettier --check path/to/file.ts
```

`npm run typecheck` is incremental and fast after the first run. Prettier ignores `.claude/skills`.

## 2. Prove every new test can fail

A test that passes whatever the code does is worse than none. For each test you add:

1. Break the code it guards: flip one operator, drop one filter, return early. `sed -i` on a copy is fine.
2. Run the test and see it go red **for that reason**.
3. Put the code back and see it go green.

Keep the backup outside the repository (the scratchpad), and check `git diff` is clean of the mutation afterwards.
When a mutation survives, the test is checking the wrong thing; tighten it rather than deleting the mutation.

## 3. Before committing

```bash
npm run check          # typecheck → lint → format:check → test; several minutes
```

Lint runs without its cache on purpose: a type-aware rule can fail in a file nobody touched. Read the summary lines
(`Tests:`, `error(s) across`), not just the exit code.

**The MongoDB suites skip locally when no MongoDB can be downloaded**, and say so at the start of the run
("No MongoDB here — every database suite will report as skipped"). They are real only on CI, where
`REQUIRE_DB_TESTS=1` makes a missing database a failure. If the change touches a repository or a query, say that
its suite ran only on CI, and watch that job.

## 4. When the change touches loading, naming, the build or a `define*` contract

```bash
rm -rf dist && npm run build
grep -rl 'require("@core\|require("@lib\|require("@commands' dist   # must print nothing
```

Then the loader smoke test, verbatim from AGENTS.md §3 (it loads `dist/core/loader.js` against a stub client and
prints the counts). Compare against the last known counts: 98 commands, 53 buttons, 4 menus, 107 aliases and 36
events at 2.6.0. A count that moved without a reason is the bug.

## 5. When the change touches dependencies

```bash
rm -rf node_modules && npm ci        # proves the lockfile installs cleanly
npm run audit
```

See the `testify-dependencies` skill for vetting a package and keeping the lockfile intact.

## 6. Reading CI

`gh` reaches GitHub through REST only (`gh api`); `gh pr`, `gh run` and other porcelain use GraphQL and may be
refused. The repository is `Kkkermit/Testify`.

```bash
B=testify/chore-52
gh api "repos/Kkkermit/Testify/actions/runs?branch=$B&per_page=5" \
  --jq '.workflow_runs[] | "\(.id) \(.name) \(.event) \(.status) \(.conclusion) \(.head_sha[0:8])"'
gh api repos/Kkkermit/Testify/actions/runs/<run-id>/jobs \
  --jq '.jobs[] | "\(.id) \(.name) \(.status) \(.conclusion)"'
gh api repos/Kkkermit/Testify/actions/jobs/<job-id>/logs | grep -n "error\|FAIL\|✕" | head -40
gh api repos/Kkkermit/Testify/commits/<sha>/check-runs --jq '.check_runs[] | "\(.name) \(.conclusion)"'
```

CI's jobs are **Typecheck, lint, format**, **Tests** (Windows, with MongoDB), **Dashboard tests** (Windows),
**Build** (with the alias grep) and **Dependency audit**. A pull request from a branch here runs nothing of its own;
the push already ran CI on that commit, and its checks show on the pull request.

To start CI or the nightly on a branch by hand (the nightly runs Snyk, which nothing else does):

```bash
gh api --method POST repos/Kkkermit/Testify/actions/workflows/ci.yml/dispatches -f ref="$B"
gh api --method POST repos/Kkkermit/Testify/actions/workflows/nightly.yml/dispatches -f ref="$B"
```

A nightly dispatched on `main` shares a concurrency group with the scheduled one, which cancels it; dispatch on a
branch, or wait for the schedule. A failed nightly opens an issue labelled `ci-failure`; once the cause is fixed and
a run is green, close it with a comment naming the fix.

## Windows, macOS and Linux

CI's tests run on Windows and the nightly on all three. Build expected paths with `join` and `delimiter`, never a
POSIX literal; a fake binary is a script Node runs; pin `process.platform` around a branch that acts on the machine
(AGENTS.md §17).
