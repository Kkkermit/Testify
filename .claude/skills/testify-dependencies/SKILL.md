---
name: testify-dependencies
description: Adding, upgrading, pinning or removing a dependency in the Testify repository, and clearing an npm audit or Snyk advisory. Covers vetting a package before it goes in, allowScripts for install scripts, exact versions, keeping package-lock.json to the change you meant, overrides and their reasons in docs/security.md, the expiry rules for .nsprc and .snyk suppressions, and proving it with npm ci, npm run audit and a nightly run. Use for any change to package.json or package-lock.json, a Dependabot pull request, a failing Dependency audit job, or a nightly issue about Snyk or npm audit.
---

# Dependencies in Testify

AGENTS.md §2 (allowScripts), §3 (step 3 of verification), §20 (suppressions) and `docs/security.md` ("Dependency
scanning", "Version pins") are the rules. This is the procedure.

## Before adding anything

- **Prefer no new dependency.** This is a self-hosted bot that has to install on Windows, macOS and Linux with
  nothing extra: a few lines of code beat a package, and a package with native code or a download beats nothing
  only when it degrades without failing the install (see how `ffmpeg-static` and `youtube-dl-exec` are
  `optionalDependencies`, AGENTS.md §21 on music).
- **Read it before trusting it**: who publishes it, when the version was published (a release a few hours old with
  no notes is a reason to wait or pick the one before), whether it has an install script, and what it pulls in
  (`npm view <pkg>@<version> dependencies scripts time`). Read the diff between your current version and the new
  one when fixing an advisory.
- **Exact versions.** `.npmrc` has `save-exact=true`; keep it that way by hand too.
- **An install script must be named in `allowScripts`** in `package.json`, in the same change.
- `shared/` takes zod and nothing else; the dashboard's dependencies go in `dashboard/package.json`.

## Keeping the lockfile to the change

npm versions disagree about the lockfile: the one this session has may add or drop `libc` and `peer` fields, or
whole optional entries, on any install. A lockfile diff full of those is noise that a reviewer cannot check.

1. Save it first: `cp package-lock.json <scratchpad>/lock.before.json`.
2. Make the change (`npm install <pkg>@<exact>`, or edit `package.json` and run `npm install`). Use the Node in
   `.nvmrc` (`nvm use`) when it is available.
3. `git diff --stat package-lock.json`, then read the diff. Every hunk should be the packages you meant to move and
   what they newly need. Put any other entry back from the saved copy, editing the lockfile as JSON with tabs
   (`JSON.stringify(lock, null, "\t") + "\n"` round-trips it byte for byte).
4. For a single version or integrity change, editing the lockfile entry directly is cleaner than running npm.
5. Prove it: `rm -rf node_modules && npm ci`, then `npm ls <pkg>` shows one copy at the version you meant, with no
   `invalid` and no `ERR`.

`npm update` can nest a second copy of a package below an override instead of moving the one you meant; check
`npm ls` before believing it worked.

## Fixing an advisory

1. Find the path: `npm ls <pkg>` and `npm explain <pkg>`.
2. **Upgrade the direct dependency** when a release of it takes the fix.
3. Otherwise **pin with `overrides`**, scoped as narrowly as works (`"parent": { "child": "^x" }`, or keyed on the
   affected major such as `"undici@^5"`), and add a row to the **Version pins** table in `docs/security.md` saying
   what reaches it, which advisories the version fixes, and why it is scoped that way. Drop a pin the moment its
   parent no longer needs it.
4. **A suppression is the last resort.** `.nsprc` (npm audit) and `.snyk` entries each need why it cannot be fixed
   now, the version that fixes it (or `no fixed release yet` with an expiry inside 90 days), and a hard expiry
   within a year; `tests/config/suppressions.test.ts` fails on any entry without them.
5. `npm run audit` must pass. CI's **Dependency audit** job runs it on every push, and `develop` requires it.

**Snyk finds things npm audit does not**, and its site may not be reachable from here. Prove a Snyk fix by
dispatching the nightly on your branch (see `testify-verify`) and reading the `snyk` job's log for `0 issues` or
the advisories that remain. Name each advisory a version fixes from the package's own release notes or advisory
page, not from memory.

## After a nightly failure

The nightly opens an issue labelled `ci-failure` naming the jobs that failed. Fix it on a `testify/chore-<nn>`
branch, verify with a dispatched nightly on that branch, and once the fix is merged and a scheduled run on `main` is
green, close the issue with a comment naming the pull request.

## Dependabot

Dependabot opens pull requests into `develop` (`.github/dependabot.yml`). Treat each like any other: read the
changelog, check the lockfile diff is only that package, and let CI decide. A major version gets its own branch
and its own reading of the migration notes.
