# Naming conventions

**camelCase basename + a domain suffix.** The suffix makes the kind of module visible in an editor tab, a stack
trace and a `git log` line — and for commands and events it is **load-bearing**, because the loader globs on it.
A file that misses its suffix is silently never registered.

| Suffix          | For                              | Example                              |
| --------------- | -------------------------------- | ------------------------------------ |
| `.command.ts`   | a command, on both surfaces      | `commands/moderation/ban.command.ts` |
| `.event.ts`     | a gateway event handler          | `events/ready/ready.event.ts`        |
| `.menu.ts`      | a right-click action             | `menus/warn.menu.ts`                 |
| `.util.ts`      | a shared helper                  | `lib/format/duration.util.ts`        |
| `.types.ts`     | a domain's shared types          | `lib/music/music.types.ts`           |
| `.constants.ts` | a domain's shared constants      | `lib/music/music.constants.ts`       |
| `.schema.ts`    | a Mongoose model                 | `database/models/economy.schema.ts`  |
| `.test.ts`      | a test (drops the source suffix) | `tests/core/loader.test.ts`          |

Loader globs: `commands/*/*.command.{js,ts}`, `events/**/*.event.{js,ts}` and `menus/*.menu.{js,ts}`.
`tests/core/conventions.test.ts` enforces the suffixes.

**Unsuffixed, deliberately:** `src/index.ts`, everything in `src/core/` and `src/config/`, everything in
`src/buttons/`, everything in `scripts/`, and `*.config.ts` at the root.

**There is no `.slash.ts` or `.prefix.ts`, and reintroducing either would be a mistake.** Commands were renamed
from `.slash.ts` to `.command.ts` precisely because one object serves both surfaces — a suffix naming one surface
describes an architecture this codebase does not have. There has never been a single `.prefix.ts` file.

The original's `.function.js` layer has **no counterpart here and must not be introduced** — that job is
`core/loader.ts`, and a typed loader beats a set of files that mutate the client.
