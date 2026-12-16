---
name: testify-branch-and-pr
description: Branching, committing, pushing and opening pull requests in the Testify repository. Naming the next testify/<type>-<nn> branch (counting pull requests as well as remote branches), the type: Capitalized subject commit format commitlint enforces, pushing with retries, writing a pull request body from the repository's template, and following one through CI to merge. Use when starting new work, before committing, when a commit is refused by the commit-msg hook, and when asked to open, update or merge a pull request.
---

# Branches, commits and pull requests

AGENTS.md §19 is the rule. Two standing limits: **do not open a pull request unless the person asked for one**, and
**never push to `main` or `develop`** (`main` is protected and only takes the release pull request).

## The branch

`testify/<type>-<nn>`, cut from the latest `develop`:

| Type      | For                                       |
| --------- | ----------------------------------------- |
| `feature` | A new feature, or a change to one         |
| `bugfix`  | A bug fix                                 |
| `chore`   | Dependencies, CI, tooling and maintenance |
| `docs`    | Documentation only                        |

The number is one past the highest that type has used, **counting pull requests too**, because a merged branch is
usually deleted. Two digits until it needs three. A merged branch is never reused.

```bash
T=feature
{ git ls-remote --heads origin | cut -f2
  gh api --paginate "repos/Kkkermit/Testify/pulls?state=all&per_page=100" --jq '.[].head.ref'
} | grep -oE "^(refs/heads/)?testify/$T-[0-9]+$" | grep -oE '[0-9]+$' | sort -n | tail -1
git fetch origin develop && git switch -c testify/$T-<next> origin/develop
```

(`scripts/release.ts`'s `nextBranch` does the same for `chore`; the Prepare release workflow uses it.)

A session may be told to develop on a different, given branch; that instruction wins over the naming here.

## Commits

`type: Capitalized subject`, one line, at most 100 characters, **no scope, no body, no trailers, no `!`**. The
`commit-msg` hook runs commitlint and refuses anything else; `npm run commit` asks for the parts and refuses a long
header as it is typed. Types: `feat fix docs style refactor perf test chore add update remove`.

```
fix: Stop the casino paying twice when Play again is pressed twice
chore: Bump the version to 2.7.0
```

The `pre-commit` hook runs the type check and lint-staged (ESLint and Prettier on staged files). Run
`npm run check` yourself first; the hook does not run the tests. Commit related work together: a rename sweep is
one commit, not a hundred. Never commit `.env`, tokens or real IDs; `cluster0.example.mongodb.net` in docs.

If a person asked for commits under a particular name and email, pass them per commit
(`git -c user.name=… -c user.email=… commit …`) rather than changing the repository's config.

## Pushing

```bash
git push -u origin testify/<type>-<nn>
```

Retry a network failure up to four times, waiting 2, 4, 8 and 16 seconds. If the push is rejected because the
remote has commits you lack, fetch and merge them (they may be your own earlier work); do not force-push.

## The pull request

Into `develop`, never `main`. `gh` here reaches GitHub through REST only:

```bash
gh api repos/Kkkermit/Testify/pulls -f title="Fix the casino paying twice" \
  -f head=testify/bugfix-16 -f base=develop -F body=@body.md --jq .html_url
```

The title is the commit subject's sentence without the `type:` prefix. The body follows
`.github/pull_request_template.md`: **What this changes**, **Why**, **How to verify**, then the **Checklist** with
each box ticked or explained (`(no command changed)`). Write what changed for a reader, not a diary of the work;
name anything not verified (live Discord, the MongoDB suites that only run on CI). Look at a recent merged one for
the voice: `gh api "repos/Kkkermit/Testify/pulls?state=closed&base=develop&per_page=3" --jq '.[].body'`.

## Following it through

- CI runs on the push, not on the pull request; its checks appear on the pull request
  (`gh api repos/Kkkermit/Testify/commits/<sha>/check-runs`). `develop` requires the dependency audit.
- A failing check on your own pull request is yours to fix: diagnose from the job log (`testify-verify`), push a
  fix, and repeat until green.
- Merge only when asked: `gh api --method PUT repos/Kkkermit/Testify/pulls/<n>/merge -f merge_method=merge`.
  History here uses merge commits ("Merge pull request #n from …"), which the release notes are drafted from.
- After a merge, the branch number is spent; follow-up work takes the next one.
