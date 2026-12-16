# Skills

Skills load for anybody working in this repository, including the remote sessions on claude.ai/code, whose container is
rebuilt from the repository every time and where a `/plugin install` would not survive. Each directory is a skill: a
`SKILL.md` with `name` and `description` frontmatter, plus whatever references it carries. `shared/` is not a skill; the
accessibility ones read `../shared/methodology.md`.

There are two kinds: Testify's own, written for this repository, and design skills vendored from elsewhere.

## Testify's own

They turn `AGENTS.md` and [`docs/conventions/`](../../docs/conventions/README.md) into procedures and point back into
them rather than copying them, so those files stay the authority and a skill costs little to load. Most carry a script
in `scripts/` that does in one call what would otherwise be a long, easily mistyped command. The scripts are plain Node
(`.mjs`, one `.cjs`), so they need nothing the repository does not already have; run them from the repository root.

| Skill                   | For                                                               | Scripts                                     |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------- |
| `testify-map`           | The file behind a command, custom ID or URL; the convention on it | `find.mjs`, `section.mjs`                   |
| `testify-new-feature`   | Every registry, file and note a feature has to reach              |                                             |
| `testify-scripts`       | Every npm script, and which are live or destructive               |                                             |
| `testify-verify`        | Proving a change, mutation, the built `dist/`, reading CI         | `prove-red.mjs`, `dist-check.cjs`, `ci.mjs` |
| `testify-branch-and-pr` | Branch numbering, the commit format, pull request bodies          | `next-branch.mjs`                           |
| `testify-dependencies`  | Packages, the lockfile, advisories and suppressions               | `lock-diff.mjs`                             |
| `testify-release`       | What would ship, the Prepare release workflow, the checks after   | `release-check.mjs`                         |
| `testify-i18n`          | The eight languages, and every translation problem in one pass    | `check.mjs`                                 |
| `testify-screen-check`  | Dashboard screens in a real browser on fixture data               | `sweep.mjs` (needs Playwright)              |

Every script starts with a line saying what it is for and a `USAGE` text, which `--help` prints and which names what the
script reads. Each was run against the real repository and GitHub, and the ones that judge something were shown to fail
on a planted fault. `tests/skills/skillScripts.test.ts` runs the offline ones against the repository on every CI run, so
a change to how commands, routes, lockfiles or locales are written that would leave a script answering nothing fails
there rather than in somebody's session. The scripts that need the network, a build or a browser (`ci.mjs`,
`next-branch.mjs`, `release-check.mjs`, `dist-check.cjs`, `prove-red.mjs`, `sweep.mjs`) are covered only for `--help`;
when what they read changes shape, run them by hand.

## Vendored design skills

| Directory                                                      | Upstream                                   | Installs as        |
| -------------------------------------------------------------- | ------------------------------------------ | ------------------ |
| `frontend-design`                                              | `anthropics/skills`                        | skill directory    |
| `web-design-guidelines`                                        | `vercel-labs/agent-skills`                 | skill directory    |
| `react-best-practices`                                         | `vercel-labs/agent-skills`                 | skill directory    |
| `composition-patterns`                                         | `vercel-labs/agent-skills`                 | skill directory    |
| `uiux-design-system`                                           | `nextlevelbuilder/ui-ux-pro-max-skill`     | marketplace plugin |
| `bencium-innovative-ux-designer`, `design-audit`, `typography` | `bencium/bencium-claude-code-design-skill` | marketplace plugin |
| `accessibility-*` (five), `shared`                             | `accesslint/claude-marketplace`            | marketplace plugin |

`docs/dashboard/guide.md`'s "Which skill to reach for" says which of these answers which design question.

Two of those repositories are **not** plugin marketplaces despite looking like it: `vercel-labs/agent-skills` has no
`.claude-plugin/marketplace.json` at all, and `anthropics/skills` is a marketplace whose plugins are `document-skills`,
`example-skills` and `claude-api`, none of which contains `frontend-design`. Both were copied from `skills/`, so
`/plugin marketplace add` on either would have failed.

### What was left out, and why

Skills are chosen by their description, so one that does not fit this repository still gets offered, and the dashboard
is not the place for its advice. These were removed:

| Skill                               | Why it does not belong here                                                       |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| `uiux-banner-design`, `uiux-slides` | Social banners and HTML slide decks                                               |
| `uiux-brand`, `uiux-design`         | Logos, brand identity programmes and icons generated with an image model          |
| `uiux-ui-styling`                   | shadcn/ui and Radix, which the dashboard does not use                             |
| `bencium-impact-designer`           | A copy of `frontend-design`                                                       |
| `bencium-controlled-ux-designer`    | Asks before every design decision, where `bencium-innovative-ux-designer` decides |

`uiux-design-system` stays for its token architecture. Its slide generator and its references to the `brand` and
`ui-styling` skills do not apply here. Nothing else from `ui-ux-pro-max` was vendored: its CLI source, screenshots,
gallery and preview directories are 22 MB of build tooling and marketing assets that no skill reads.

## Which of these decides a design question

**The design skills lead the dashboard's visual direction.** `docs/dashboard/guide.md` §19 documents the palette, type
scale and spacing that exist today, and that is a **baseline to rewrite against** rather than a contract to defend.
Where a skill's guidance and §19's current values disagree, the skill wins and §19 is updated to match what was built.

Three things do **not** move, because they are architecture rather than aesthetics:

- **Tokens stay the single source.** A rewrite may change every value in `@theme`; it may not start putting hex values
  in `.tsx`. The point of §19.1 is that one decision lives in one place, and that survives any restyle.
- **The accessibility floor stays a floor.** `jest-axe` runs on every page test, and the WCAG 2.2 target sizes and the
  `sr-only`-not-`hidden` rule (§14, §15 and §22) are not style opinions. The `accessibility-*` skills raise that floor;
  nothing lowers it.
- **The security boundary is untouchable.** No skill's advice justifies `dangerouslySetInnerHTML`, an inline script, or
  anything else the CSP in §9 exists to make inert.

## Updating them

Testify's own are edited here like any other file, and Prettier formats them as it does the rest of the repository.
ESLint leaves the whole folder alone, because its type-aware rules need a tsconfig these plain Node scripts are not in.
For a vendored skill there is no lockfile: re-clone the upstream repository and copy the directory over; the table above
says which repository. Vendored skills are in `.prettierignore`, so an update is a clean diff rather than a reformat.

## A note on the scripts

`uiux-design-system` carries Python and CommonJS scripts: token generators and validators, a slide search, and a
background fetcher that scrapes Pexels. None runs on its own and none contains a key. Read one before you run it, the
same as any vendored script.
