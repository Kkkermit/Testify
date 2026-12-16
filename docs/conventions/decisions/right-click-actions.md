# Right-click actions ask what their command asks

A member's right-click menu has **Warn** and **Time out**, and a message's has **Report message** and **Add to
starboard**, under **Apps**. Each is one `.menu.ts` file in `src/menus/`, exported with `defineContextMenu`, which the
loader finds and registers beside the commands. Five things about them are load-bearing:

- **Each belongs to a command and goes off with it.** `switchedBy` names the command (`warn`, `mute`, `modmail`,
  `starboard`), and `checkContextMenu` in `checks.ts` asks its pause, blacklist and switches through
  `checkOpenControl`, then the action's own `permissions` and the bot's `botPermissions`. Discord hides an action from
  anybody without its default permissions, but a server can hand it to anybody in its own settings, so the gate is
  asked here too. The loader test fails on a `switchedBy` that names no command.
- **A form is asked the same again on submit**, because a role can change while it is open. Warn and Time out open a
  form (`buttons/moderationForm.ts`), Report message one of its own (`buttons/messageReport.ts`), and both are
  `ownerOnly` with the person last.
- **They do exactly what the command does.** Warn goes through `issueWarning`, Time out through `timeoutMember`, and
  both answer with the command's own embed (`warnedEmbed`, `timedOutEmbed`), so the case is numbered and the step is
  taken as `/warn create` and `/mute` would. Add to starboard is `addToStarboard`, which claims the post like a star
  would, so two moderators cannot post it twice, and puts back a repost that was taken down because a moderator asked.
- **A report is posted, never stored.** `sendReport` reads the message again and posts it to the mod mail channel with
  `allowedMentions` letting through only the role the server chose, since the quote is somebody's own words. Each
  person may report a message once and `REPORT_LIMITS.perHour` messages an hour, remembered in memory only
  (`clearReports`). The privacy notice says so (`legal.messagesP5`).
- **Discord takes five of each kind**, and a sixth refuses every command in the same registration, which the loader
  test pins. A menu has a `description` that Discord never shows; `docs/commands.md` lists them from it.
