# Lint, format, style

**Prettier is fully decoupled from ESLint** — `eslint-config-prettier` last, no `eslint-plugin-prettier`.
`.prettierrc` is exactly:

```json
{ "useTabs": true, "printWidth": 120, "trailingComma": "all", "arrowParens": "always" }
```

`eslint.config.mjs` is a flat config with type-aware rules via `projectService`. The ones that shape the code:

| Rule                                          | Why                                                          |
| --------------------------------------------- | ------------------------------------------------------------ |
| `no-console: "error"`                         | Use `client.logger`. Off in `scripts/` and tests.            |
| `no-floating-promises`, `no-misused-promises` | An un-awaited registration once raced `client.login()`       |
| `import-x/order`                              | Node builtins → packages → aliases, alphabetical             |
| `import-x/no-cycle` (`maxDepth: 6`)           | Barrels plus cross-references make cycles easy               |
| `switch-exhaustiveness-check`                 | Adding a shop section becomes a compile error, not a bug     |
| `no-restricted-syntax`                        | Bans bare `new EmbedBuilder()` outside the three embed files |
| `no-extraneous-dependencies`                  | The original resolved packages through transitive hoisting   |

**Every text file is LF on every OS**, which `.gitattributes` enforces rather than `.editorconfig` requests. Git
for Windows checks files out as CRLF by default, and a CRLF clone fails `format:check` on every file and breaks
the husky hooks, whose shebang line then ends in a carriage return.

**Every override in that config carries a comment explaining why.** Keep that — an unexplained override rots.

`scripts/lintRunner.ts` drives the ESLint Node API: colourised per-file report, and **exits non-zero on errors
only — warnings never fail the build.** `--cache` reuses results by content (`LINT_CACHE`), and is off by default:
ESLint judges each file on its own while the type-aware rules read others, so adding a shop section can break the
`switch-exhaustiveness-check` in a file nobody touched, and a cached result for that file would hide it.

## Code

- **No number Discord defined.** discord.js exports an enum for nearly everything — `ButtonStyle.Primary`, not
  `1`; `AutoModerationRuleEventType.MessageSend`, not `1`. A duration is a named constant in `constants.ts`, never
  an inline `86400000`.
- **Async is awaited, all of it.** `await Promise.all(items.map(fn))`, never `items.forEach(async …)`, which awaits
  nothing. A loop that runs in order says why.
- **Every repeating timer goes through `TimerRegistry`** on the client, so shutdown can clear it, a job cannot
  overlap its own previous run, and a failure is reported under `JOB_<NAME>`.
- **A regex that reads what people type runs in one pass.** The link filter reads every message the bot sees, in
  every server, and its old pattern took five seconds over one long run of `a-`. `containsLink` needs one letter
  before the domain rather than a run of them, and `parseDuration` refuses anything longer than a real length.

## Comments

**This is a standing instruction for the repo: do not write AI-flavoured commentary.** The default is no comment.
Fewer, shorter, and only where the code genuinely cannot speak for itself.

Hard rules:

- **One sentence.** A doc comment is `/** … */` on a single line unless a second sentence is truly load-bearing.
  Multi-paragraph blocks are for `docs/conventions/`, not for source files.
- **Never narrate the change.** No "the original did X", "this used to be Y", "three fixes failed before this".
  That is what `git log` is for, and it rots the moment the code moves on.
- **Never restate the identifier.** `/** Formats a number. */` above `formatNumber` earns nothing and is deleted
  on sight.
- **Never explain your own reasoning to the reader.** "The panel is an ordinary message, so the permission is the
  gate" is a note to a reviewer, not a comment.

What still earns one:

- A constraint a reader could not infer, stated flatly:
  `// A V2 message cannot carry an embed, so the confirm row goes inside the container.`
- A magic value or an API quirk: `// 10026 is "unknown ban" — already unbanned, which is not a failure.`
- A one-line file header saying what the module is for.
- A `/** */` above a test naming the bug it pins.

Match the surrounding density. Measured over non-blank lines with tests excluded: `dashboard/src` sits at
**0.7%** comment lines, `src/` at **2.9%** and `shared/src` at **3.5%**. The higher figures in `src/api/` and
`shared/` are deliberate, because a security constraint and a two-surface contract are exactly the things a reader
cannot infer. Outside those, a new file well above the local figure is a signal to cut rather than a sign of
thoroughness. `npm run check` will not catch a comment that only restates its identifier; read it back and ask
what the signature already said.
