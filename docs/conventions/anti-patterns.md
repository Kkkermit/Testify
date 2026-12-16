# Anti-patterns that must not come back

These are the classes of defect found in the original JavaScript bot — a 100-finding audit, kept in `git log` —
and the conventions above exist to prevent them:

1. Reading `process.env` before the env file loads, and trusting `dotenv` to override an already-loaded value
   (it does not). One validated `loadEnv()` first, always.
2. Un-awaited async registration, so login races the command deploy.
3. Handlers registered twice because a directory scan re-invokes a module that was already called directly.
4. A circular import back into the entry point, resolving to `{}` and being used as a client.
5. Properties bolted onto the client at runtime — 20 of them in the original. Declare fields on `TestifyClient`.
6. Global single-slot state for per-interaction data (`client.helpData`).
7. A handler whose parameters are in the wrong order, so its first guard always returns and the feature is
   silently dead. Two features in the original never ran once.
8. `catch` blocks calling `interaction.reply()` with no `replied`/`deferred` guard.
9. Raw errors interpolated into user-visible embeds.
10. Swallowing an error into a `.catch()` that only logs, then continuing on a possibly-undefined value.
11. Read-modify-`save()` on balances with no atomic operation — money can be duplicated.
12. Two models sharing one collection with different shapes.
13. Directory scans resolved against the CWD (`readdirSync("./src/…")`), which breaks `dist/` and any start from
    another directory. Use `core/paths.ts`.
14. `console.*` as the log path, and a logger that drops the error object it was handed.
15. Undeclared dependencies resolving through transitive hoisting.
16. An alias map duplicated across several files, and a category enum whose values drift from the folder names.
17. A commit convention with nothing enforcing it.
18. A README describing features and scripts that do not exist. Regenerate `docs/commands.md`.
19. **A user-facing flow that requires typing an ID.** `/shop buy <id>` made people read an ID out of one message
    and retype it. If the bot knows the catalogue, the user should be picking from it. `/use <item>` and
    `/pet buy <species>` were both deleted for this — the inventory panel and the shop already put a button
    beside each thing, and `/use`'s autocomplete was a hardcoded list of three items that did not even match the
    real catalogue.
20. **A control that acts on data it is not showing.** A Use button beside someone else's item that spends yours.
21. **Two commands that do one job.** `/leaderboard`'s top-level `run` was a verbatim copy of its `economy`
    subcommand, and the levelling board was hidden as a second subcommand of an economy command. One command,
    one implementation, and a button to swap boards.
