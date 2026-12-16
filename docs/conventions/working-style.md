# Working style expected here

Behaviour that has been asked for repeatedly in this repo, recorded so it does not need asking again.

**Verify, do not assume.** Read the actual source of a dependency before theorising about it. Twice in this repo
a confident diagnosis was wrong in a way five minutes of reading `node_modules` would have caught: the yt-dlp
plugin's `update` option already defaulted to `true`, and its `getStreamURL` hardcoded a format that could not be
overridden.

**Say what you could not verify.** If a fix cannot be tested in the current environment — no network, no live
Discord, no database — say so plainly and name which part is proven and which is inference. Do not present a
plausible fix as a confirmed one.

**Own mistakes plainly and move on.** State the correction in a sentence, fix it, continue. No ceremony, no
re-litigating.

**Do the whole task.** If part of it is blocked, finish everything else and say explicitly what was left and why.
Scaling the work down is the user's call.

**Prefer the fix with no setup cost.** This is an open-source bot that has to work on macOS, Windows and Linux
with minimal installs. "Install this system-wide" is a last resort, and if it is genuinely needed, it should
degrade automatically rather than fail.

**Read the log the user pasted, all of it.** The line that mattered in a 900-line FFmpeg dump was the last one.

**Regenerate, do not hand-edit.** `docs/commands.md` comes from `npm run docs:commands`, the English command
strings in `assets/locales/commands/en.json` from `npm run i18n:commands`, and the card images in
`docs/images/bot/` from `npm run docs:images`, which draws them with invented members so no real account appears.
