# Import aliases and barrels

Always import by alias. Never a relative path that climbs (`../../`).

```ts
import { theme } from "@config/theme";
import { embed } from "@lib/discord";
import { defineCommand, type CommandInput } from "@core/command";
```

| Alias                                                                                            | Points at               | Barrel? |
| ------------------------------------------------------------------------------------------------ | ----------------------- | ------- |
| `@core`                                                                                          | `src/core/index.ts`     | yes     |
| `@config`                                                                                        | `src/config/index.ts`   | yes     |
| `@lib`                                                                                           | `src/lib/index.ts`      | yes     |
| `@lib/<domain>` — `@lib/music`, `@lib/discord`, …                                                | `src/lib/*/index.ts`    | yes     |
| `@database`                                                                                      | `src/database/index.ts` | yes     |
| `@api/*`, `@commands/*`, `@events/*`, `@buttons/*`, `@menus/*`, `@jobs/*`, `@root/*`, `@tests/*` | direct                  | no      |

**One alias map only** — `tsconfig.json` `compilerOptions.paths`. `jest.config.ts` derives its mapper from it;
`tsup` reads it and `tsc-alias` rewrites the build from it. Never write a second literal copy. Each aliased
directory is declared twice: bare for the barrel, wildcard for a single module, because a bare specifier does
not match a wildcard path.

**Every target starts `./`.** There is no `baseUrl` — it is deprecated in TypeScript 6 and gone in 7 — so path
targets resolve relative to `tsconfig.json` itself and a bare `src/…` is a compile error. Only `//` line
comments may be added to that file: `jest.config.ts` strips those before `JSON.parse`, and a `/* */` block would
break the test run.

`module` is `Preserve` and `moduleResolution` is `Bundler`, because `tsc` only type-checks here — `tsup`/esbuild
does the emit. `Node` is deprecated, and `Node16` would be right if `tsc` emitted, but it rejects dual packages
that ship a single `.d.ts` even though `require()` of them works. That was verified against the real build, not
assumed.

**`src/lib` has one import rule on each side of its barrels, and `no-restricted-imports` enforces both.**

- **Commands, buttons, events, API routes and jobs import a domain's barrel** — `@lib/music`, never
  `@lib/music/musicQueue.util`. That is what lets a module move or split inside its folder without touching a
  single command.
- **`src/lib`, `src/core` and `src/database` import the module itself**, never a barrel. A barrel loads every
  module behind it, so inside the layers the barrels are built from, a barrel import is how a harmless dependency
  becomes a cycle.
- **Tests import the module under test by its own path**, because `jest.mock` of a module is what a test
  controls, and a barrel over a partial mock hands the rest of the folder `undefined`.

`tests/core/conventions.test.ts` pins the layout: nothing loose in `src/lib` but the root barrel, a barrel in
every folder, every module in its folder's barrel, one level deep and no further. The move itself surfaced two
different types both called `PetRarity` and two `pageCount` functions — neither had been in the old root barrel,
so nothing had ever put them side by side. `@core`, `@config` and `@database` likewise name every module of their
own, which `tests/core/barrels.test.ts` pins.

> [!WARNING]
> Barrels plus `import-x/no-cycle` still need care — `src/lib/` and `src/core/` reference each other. Let the
> lint rule (configured at `maxDepth: 6`) be the check. Do **not** work around a cycle with a `require()` inside
> a function body; that is a smell, not a pattern.
