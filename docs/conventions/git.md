# Committing and branching

**Format: `type: Capitalized subject`.** No scopes, no bodies, no `!`, no trailers. Enforced by a `commit-msg`
hook running commitlint — not by asking nicely. Eleven types:

| Type       | Meaning                             |
| ---------- | ----------------------------------- |
| `feat`     | A new feature                       |
| `fix`      | A bug fix                           |
| `docs`     | Documentation changes               |
| `style`    | Code style (formatting, etc)        |
| `refactor` | Refactoring with no feature change  |
| `perf`     | Performance improvements            |
| `test`     | Adding or updating tests            |
| `chore`    | Maintenance, dependency updates     |
| `add`      | Adding new features or files        |
| `update`   | Updating existing features or files |
| `remove`   | Removing features or files          |

`add`, `update` and `remove` are house-style extensions beyond Conventional Commits.

```
feat: Added Components V2 panels for economy and audit logging
fix: Try every unencrypted SoundCloud transcoding before failing
remove: Removed the music system
refactor: Renamed command files from slash to command
```

`npm run commit` is a guided wizard. It uses `execFile("git", ["commit", "-m", msg])` with an argv array — never
interpolate a message into a shell string, or a `"`, backtick or `$` breaks or injects. It refuses a header past
100 characters as the subject is typed, from the same rules `commitlint.config.mjs` holds, so a message is never
written only for the hook to turn it away.

**Hooks:**

| Hook         | Runs                                |
| ------------ | ----------------------------------- |
| `pre-commit` | `npm run typecheck` + `lint-staged` |
| `commit-msg` | `commitlint`                        |

`lint-staged` runs ESLint and Prettier on the staged files and nothing else. `typecheck` is in `pre-commit` because
staged-only linting cannot see a type error introduced in an unstaged file. There is no `pre-push` hook: the tests
run in CI, not on the way out of somebody's machine.

**`main` is what runs; `develop` is where work lands.** `main` is protected and is the code deployed to the bot,
so nothing is pushed to it directly. Every change is a pull request into `develop`, and every few days a release
pull request from `develop` into `main` ships what has gathered there.

**Every piece of work gets its own branch, cut from the latest `develop`:** `testify/<type>-<nn>`, where the type
says what the work is and the number counts up per type, two digits until it needs three.

| Type      | For                                       | Example              |
| --------- | ----------------------------------------- | -------------------- |
| `feature` | A new feature, or a change to one         | `testify/feature-01` |
| `bugfix`  | A bug fix                                 | `testify/bugfix-01`  |
| `chore`   | Dependencies, CI, tooling and maintenance | `testify/chore-01`   |
| `docs`    | Documentation only                        | `testify/docs-01`    |

The next number is one past the highest that type has used, counting the pull requests as well as the remote
branches, because a merged branch may since have been deleted. A branch is never reused once its pull request has
merged; follow-up work takes the next number.

```bash
git fetch origin develop
git checkout -b testify/bugfix-02 origin/develop
```

Push with `git push -u origin <branch>`; on a network failure retry up to four times with exponential backoff
(2s, 4s, 8s, 16s).

**Do not open a pull request unless explicitly asked**, and when asked, open it against `develop` — never `main`,
which only takes the release pull request.

**Before committing:** `npm run check`, plus the loader smoke test from [running, testing and verifying](verifying.md) if you
touched loading, naming or the build. Regenerate `docs/commands.md` if the command surface changed. Commit related
work together — a rename sweep is one mechanical commit, not 100.
