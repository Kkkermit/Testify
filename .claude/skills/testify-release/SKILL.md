---
name: testify-release
description: Release a new version of Testify. Shows what develop would ship, runs the Prepare release workflow or bumps by hand, writes the release notes, and checks the tag, GitHub Release, Docker image and nightly afterwards. Use when asked to release, ship, tag or bump a version, write release notes, or find out why a release or image did not appear.
---

# Releasing Testify

`docs/conventions/ci.md` is the rule. **Preparing is as far as a request to prepare goes**: merging into `develop` or
`main` waits until the person asks.

```bash
node .claude/skills/testify-release/scripts/release-check.mjs          # what develop would ship, and what is open
node .claude/skills/testify-release/scripts/release-check.mjs 2.7.0    # afterwards: tag, Release, runs, image, nightly
```

**A push to `main` whose version is not yet tagged is a release**: `release.yml` tags `release/v<version>`, publishes
`v<version> Testify` from the merged pull request's `## Release notes` section, and pushes `ghcr.io/kkkermit/testify` as
the version, `latest` and `sha-<commit>`. The image job runs on every push to `main`, so a release merged without a bump
moves `latest` and overwrites that version's tag. The bump merges first.

**The version**: patch for fixes only, minor when a behaviour changes or something is added, major for a breaking change
to setup, data or commands. The release pull request's **Why** names the change that decided it.

## The usual way

1. **Actions → Prepare release**, with the version (`2.7.0`). From a session:
   `gh api --method POST repos/Kkkermit/Testify/actions/workflows/prepare-release.yml/dispatches -f ref=main -f 'inputs[version]=2.7.0'`.
   It runs from the default branch, so only once the workflow file is on `main`.
2. It opens the bump into `develop` (on the next `testify/chore-<nn>`, with `main` merged in and CI started) and the
   release pull request into `main`, with notes drafted from the merged titles. A refusal to open them means the
   repository needs **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**.
3. **Rewrite the notes** for the people who run the bot, in the shape of 2.6.0's
   (`gh api repos/Kkkermit/Testify/pulls/262 --jq .body`): `### Testify vX` and a line on the kind of release;
   `### ⚠️ Before you upgrade` with every behaviour change, new variable, intent, command, collection or migration (or
   "Nothing needs setting up"); grouped sections of bold lead and plain sentence; the full changelog link.
4. Merge the bump once its CI is green, then the release once its checks are (the `Docker image` check starts when the
   bump's merge moves `develop`).

## By hand

```bash
git fetch origin develop main
git switch -c "$(node .claude/skills/testify-branch-and-pr/scripts/next-branch.mjs chore)" origin/develop
git merge --no-edit origin/main
npm run release:bump -- 2.7.0          # the five files: three manifests, four lockfile fields, the bug template
git diff --stat                        # five files, eight lines
git commit -am "chore: Bump the version to 2.7.0"
npx tsx scripts/release.ts bump-body 2.7.0 2.6.0    # the PR body; --help lists release-body and the rest
```

Never let npm rewrite the lockfile for a bump; `release:bump` edits it as JSON. The GitHub Release showing GitHub's
generated notes means the `## Release notes` heading was missing; the image job failing means a broken `Dockerfile`,
which the release pull request's amd64 build should have caught.
