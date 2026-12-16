---
name: testify-dependencies
description: Add, upgrade, pin or remove a dependency in Testify, or clear an npm audit or Snyk advisory, keeping package-lock.json to the change meant. Use for any change to package.json or the lockfile, a Dependabot pull request, a failing Dependency audit job, or a nightly issue about Snyk or npm audit.
---

# Dependencies in Testify

`docs/conventions/setup.md` (allowScripts), `docs/conventions/ci.md` (suppressions) and `docs/security.md` ("Dependency
scanning", "Version pins") are the rules.

## Before adding one

- **Prefer none.** The bot installs on Windows, macOS and Linux with nothing extra; a package with native code or a
  download goes in `optionalDependencies` and must degrade, never fail `npm ci` (see `ffmpeg-static`).
- **Read it first**: its publisher, its install scripts and dependencies (`npm view <pkg>@<v> scripts dependencies`),
  and when the version shipped (`npm view <pkg> time --json`). A release hours old with no notes is a reason to take the
  one before. Exact versions only (`.npmrc` has `save-exact`).
- **An install script is named in `allowScripts`** in `package.json`, in the same change. `shared/` takes zod only.

## Keep the lockfile to the change

npm versions disagree about the lockfile, adding or dropping `libc` and `peer` flags and whole optional entries.

```bash
npm install <pkg>@<exact>                                              # or edit package.json, then npm install
node .claude/skills/testify-dependencies/scripts/lock-diff.mjs         # what moved, against HEAD
node .claude/skills/testify-dependencies/scripts/lock-diff.mjs --restore-noise   # put npm's habits back
rm -rf node_modules && npm ci && npm ls <pkg>                          # one copy, at the version meant
```

`lock-diff.mjs` lists additions, removals and version changes, and counts the entries that differ only in noise.
Removals it leaves to you: an entry another npm dropped (`@emnapi/*`, `ffmpeg-static`'s) goes back by hand from
`--base`. `npm update` can nest a second copy below an override; `npm ls` shows it.

## An advisory

1. `npm ls <pkg>` and `npm explain <pkg>` give the path.
2. Upgrade the direct dependency if a release of it takes the fix.
3. Otherwise pin it in `overrides`, as narrowly as works (`"parent": { "child": "^x" }`, or `"undici@^5"`), and add a
   row to the **Version pins** table in `docs/security.md`: what reaches it, which advisories the version fixes, why it
   is scoped so. Drop the pin when its parent catches up.
4. A suppression in `.nsprc` or `.snyk` is the last resort. It needs a reason, the fixing version (or the words
   `no fixed release yet`, with an expiry inside 90 days) and an expiry within a year; `suppressions.test.ts` enforces
   all three.
5. `npm run audit` must pass; `develop` requires it.

**Snyk sees what npm audit does not**, and its site may be unreachable from here: prove a fix with
`node .claude/skills/testify-verify/scripts/ci.mjs run nightly.yml <branch>`, then `ci.mjs status <branch>` for the
remaining findings. Name each advisory a version fixes from its release notes, not from memory.

Dependabot opens weekly npm and monthly Actions pull requests into `develop`; review each like any other change.
