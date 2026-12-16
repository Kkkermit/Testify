---
name: testify-branch-and-pr
description: Branch, commit, push and open pull requests in Testify. Names the next testify/<type>-<nn> branch, the commit format commitlint enforces, and the pull request body the template asks for. Use when starting work, before committing, when the commit-msg hook refuses a message, and when asked to open or merge a pull request.
---

# Branches, commits and pull requests

`docs/conventions/git.md` is the rule. **Open a pull request only when asked, never push to `main` or `develop`**, and
when the session names a branch to develop on, use that one.

## Branch

```bash
B=$(node .claude/skills/testify-branch-and-pr/scripts/next-branch.mjs feature)   # feature | bugfix | chore | docs
git fetch origin develop && git switch -c "$B" origin/develop
```

The number is one past the highest the type has used on a remote branch **or any pull request**, since merged branches
are deleted; the script counts both.

## Commit

`type: Capitalized subject`, one line, at most 100 characters: no scope, body, trailer or `!`. Types:
`feat fix docs style refactor perf test chore add update remove`. The `commit-msg` hook (commitlint) refuses anything
else, and `pre-commit` runs the type check and lint-staged but not the tests, so run `npm run check` first. When asked
to commit under a given name, pass it per commit: `git -c user.name=… -c user.email=… commit -m …`.

## Push

`git push -u origin "$B"`, retrying a network failure after 2, 4, 8 and 16 seconds. A push refused because the remote
has commits you lack: fetch and merge them, never force.

## Pull request

Into `develop`. The title is the commit subject without `type:`. The body follows `.github/pull_request_template.md`:
**What this changes**, **Why**, **How to verify**, then the **Checklist** with each box ticked or explained, and names
anything not verified. Write it to a file, then:

```bash
gh api repos/Kkkermit/Testify/pulls -f title="…" -f head="$B" -f base=develop -F body=@body.md --jq .html_url
```

`gh api` (REST) works where `gh pr` (GraphQL) is refused. CI runs on the push and shows on the pull request; follow it
with `testify-verify`'s `ci.mjs`. A failing check on your own pull request is yours to fix. Merge only when asked:
`gh api --method PUT repos/Kkkermit/Testify/pulls/<n>/merge -f merge_method=merge`. History uses merge commits, which
the release notes are drafted from.
