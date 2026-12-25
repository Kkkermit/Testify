# `@testify/shared` is a real package, not an alias

**It is deliberately absent from `tsconfig.json`'s `paths`, and adding it there would break the build in a way
nothing catches.** `tsc-alias` rewrites every alias in that map to a relative path inside `dist/`, and nothing
outside `src/` is emitted there — with the alias present it resolved `@testify/shared` to `dist/index.js`, which
is the bot's own entry point. That is anti-pattern 4 in [the anti-patterns](../anti-patterns.md), it
type-checks, and the only symptom is an empty object at runtime.

So the workspace resolves like any other package, and each consumer reads what suits it:

| Consumer          | Reads                                    | Needs a build? |
| ----------------- | ---------------------------------------- | -------------- |
| `tsc`             | the `types` export, `src/index.ts`       | No             |
| Jest              | an explicit source mapper                | No             |
| Vite              | an alias to source                       | No             |
| The dev bot       | the `development` export, `src/index.ts` | No             |
| Every npm script  | the `development` export, `src/index.ts` | No             |
| The bot's `dist/` | the `require` export, `dist/index.js`    | **Yes**        |

`prepare` builds it after any install, so a fresh clone works. Editing `shared/src` and then running the built
bot is the one case that needs `npm run build:shared` by hand.

> [!WARNING]
> **Anything that runs without the `development` condition reads `shared/dist`, and it is gitignored.** Pull a commit
> that adds an export to `shared/src`, and anything reading the old build finds that export `undefined` at runtime: a
> schema read from it dies on `Cannot read properties of undefined (reading 'safeParse')`, naming nothing that points at
> the cause. The dev bot did exactly that after a branch switch, and so did the docs generators, so every `tsx` script in
> `package.json` passes `--conditions=development`, and a test holds them to it. A script of your own run with
> `npx tsx` needs it too.

`shared/` stays dependency-light: zod and nothing else. No discord.js, no React.
