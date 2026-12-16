---
name: testify-release
description: Releasing a new version of Testify. Choosing the version, running the Prepare release workflow (or bumping by hand when it cannot run), the five files every bump touches, writing the release pull request's Release notes section, merging in the right order, and checking the tag, the GitHub Release, the Docker image and the nightly afterwards. Use when asked to release, cut, ship, tag or bump a version, to write release notes, or when a release or its image did not appear.
---

# Releasing Testify

AGENTS.md §19 (branches) and §20 (the `prepare-release`, `release` and `nightly` workflows) are the rules. Never
merge into `main` or `develop` unless the person asked you to; opening the pull requests is as far as a request to
"prepare" a release goes.

## How a release works

- Work merges into `develop` through pull requests. `main` is what runs, and only takes the release pull request
  from `develop`.
- **A push to `main` whose version is not tagged yet is a release.** `release.yml` tags `release/v<version>`,
  publishes a GitHub Release named `v<version> Testify` from the merged pull request's `## Release notes` section
  (up to the next level-two heading), and publishes `ghcr.io/kkkermit/testify` as `<version>`, `latest` and
  `sha-<commit>` for amd64 and arm64.
- **A push to `main` whose version is already tagged releases nothing**, but the image job still runs and moves
  `latest` and that version's tag. So the bump always merges before the release.

## Choosing the version

Read what merged since the last tag (`git log --merges --format=%s release/v<last>..origin/develop`). Patch for
fixes only; minor when a behaviour changes or something is added; major for a breaking change to setup, data or
commands. Say which change decided it, in the release pull request's **Why**.

## The normal way: Prepare release

1. **Actions → Prepare release → Run workflow**, and give the version (`2.7.0`, no `v`). It runs from the default
   branch, so it exists only once `.github/workflows/prepare-release.yml` has reached `main`.

   From a session, the same:

   ```bash
   gh api --method POST repos/Kkkermit/Testify/actions/workflows/prepare-release.yml/dispatches \
     -f ref=main -f 'inputs[version]=2.7.0'
   ```

2. It refuses a version that is not newer than `develop`'s or is already tagged, and a `develop` with nothing new.
   Otherwise it cuts the next `testify/chore-<nn>`, merges `main` into it, bumps the five files, pushes, starts CI
   on it, and opens:
   - **the bump**, "Bump the version to X" into `develop`;
   - **the release**, "Release vX" from `develop` into `main` (or rewrites the one already open), with notes drafted
     from the merged pull requests' titles, sorted by branch type.

   Its run summary links both. If it fails at "Open the pull requests" with a refusal, the repository needs
   **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**; the error carries
   the compare link to open it by hand meanwhile.

3. **Rewrite the release notes.** The draft is titles. Write them for the people who run the bot, in the shape of
   the 2.6.0 release (`gh api repos/Kkkermit/Testify/pulls/262 --jq .body`):
   - `### Testify vX`, then a sentence or two on what kind of release it is.
   - `### ⚠️ Before you upgrade`: every behaviour change, new variable, intent, command or collection, migration,
     and the image or `npm ci && npm run build` line. Say "Nothing needs setting up" when that is true.
   - Grouped sections with emoji headings, each a bold lead and a plain sentence on what changed for a user, not
     how it was coded.
   - `**Full changelog:** …compare/release/vPREV...release/vX`.
   - Fill **Why** and tick the **Checklist**.

4. **Merge the bump into `develop` once its CI is green**, then the release into `main` once its checks are green
   (the `Docker image` check starts when the bump's merge updates `develop`).

## By hand, when the workflow cannot run

```bash
git fetch origin develop main
git switch -c testify/chore-<nn> origin/develop     # <nn>: one past the highest chore branch or PR
git merge --no-edit origin/main
npm run release:bump -- 2.7.0                        # the same rules as the workflow
git diff --stat                                      # exactly five files, eight lines
git commit -am "chore: Bump the version to 2.7.0"
```

`npx tsx scripts/release.ts bump-body 2.7.0 2.6.0` and `release-body` print the pull request bodies the workflow
would have written; see the usage line from `npx tsx scripts/release.ts`.

**The five files**, and nothing else changes in a bump:

| File                                    | Field                                                         |
| --------------------------------------- | ------------------------------------------------------------- |
| `package.json`                          | `version`                                                     |
| `dashboard/package.json`                | `version`                                                     |
| `shared/package.json`                   | `version`                                                     |
| `package-lock.json`                     | top-level `version`, and `packages[""]`, `["dashboard"]`, `["shared"]` |
| `.github/ISSUE_TEMPLATE/bug_report.yml` | `placeholder:` under `id: version`                            |

Do not let an older npm rewrite the lockfile for a bump: `release:bump` edits it as JSON, byte for byte.

## After the merge into main

```bash
gh api "repos/Kkkermit/Testify/actions/runs?branch=main&per_page=3" \
  --jq '.workflow_runs[] | "\(.name) \(.status) \(.conclusion)"'
gh api repos/Kkkermit/Testify/releases/tags/release/v2.7.0 --jq '.name, .html_url'
gh api "users/Kkkermit/packages/container/testify/versions?per_page=3" \
  --jq '.[] | .metadata.container.tags'
```

- **Release** is green and the GitHub Release has the notes (not GitHub's generated ones, which means the
  `## Release notes` heading was missing or misspelt).
- The image has the version and `latest`.
- The next scheduled **Nightly** on `main` passes (it runs about 03:37 UTC and often starts late).

If the package listing is refused, open the repository's **Packages** page instead; do not look for another route.
