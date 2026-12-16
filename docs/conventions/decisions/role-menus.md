# Role menus hand out only what the person making them could, and nothing that moderates

`/role-menu` and the dashboard's **Role menus** screen make menus members pick their own roles from. The post is
the same for everybody — one **Choose your roles** button — and pressing it opens a private string select
pre-ticked with the roles that member already holds, so unticking is how a role is given back. Four things about it
are load-bearing:

- **The grant rule lives in one place.** `grantProblem` moved out of `src/api/middleware/reach.ts` into
  `src/lib/roles/roleReach.util.ts`, so the dashboard's `requireGrantable` and the Discord editor ask the same
  question: below the person's own highest role unless they own the server, below the bot, never managed, never
  `@everyone`. `offerProblem` adds the one rule a menu needs on top: **no role carrying `POWERFUL_PERMISSIONS`**
  (Administrator, Manage Server, Kick Members and the rest), even for the server's owner, because a self-assigned
  role that kicks lets anybody kick. `RoleSummary.powerful` greys those out on the dashboard before a save.
- **A pick is checked again on every press** (`pickProblem`): a role can be moved above the bot or given Kick
  Members after the menu was made. A role that is not on offer right now is neither given nor taken away.
- **Every post goes out with `allowedMentions: { parse: [] }`.** The role list is mentions, and pinging them would
  ping every holder of every role on the menu.
- **The same rule holds wherever the bot hands a role out by itself.** On Discord, choosing a role on join, the
  verified role or a level reward asks `chooserProblem` — Manage Roles, then the grant rule — exactly as the
  dashboard's `requireGrantable` does; `/verify` and `/levelling` asked only Manage Server, so somebody without Manage
  Roles could make Admin the prize for pressing Verify, and `/auto-role` let a role above its chooser go to whoever
  joined next, an alt included. Roles on join and the verified role go to everybody, so they also refuse a role that
  moderates (`offerProblem`) and are checked again as they are given (`isPowerful`, `pickProblem`), since a role can
  gain a permission after it was chosen. A level reward may be a staff role, because it is earned.
- **A change to a posted menu follows to its post, and a post that cannot follow is a note, not a failure**
  (`changeRoleMenu`), because the change did happen. Moving the channel takes the old post down first, so two
  copies never hand out roles side by side. Deleting a menu takes its post down and takes nobody's role away.
