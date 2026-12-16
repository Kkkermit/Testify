# The moderation screens ask what Discord would

Bans, channel tools, announcements, open tickets and the member page's timeout, roles and nickname each call the
function their command calls, so a case is numbered and a refusal is worded the same from both. Five things about
them are load-bearing:

- **Bans are read live and never stored.** `readBans` asks Discord for at most `BAN_LIMITS.maxRead` (1,000, its own
  ceiling for one read) and says when the list was cut short. Reading them asks Ban Members, because Discord shows a
  server's bans only to somebody who could lift them. A softban is lifted through `revokeSoftban`, never as a plain
  unban, or its record stays active and the job unbans them again later.
- **Roles are judged role by role, not by who outranks whom.** `grantableRoles` lists only what the reader could hand
  out in Discord, and `PUT /members/:userId/roles` replaces the whole set within that reach, so a role above the
  reader can never be taken away by being left off the list. The card stays when the member outranks the reader,
  because Discord allows that too; the timeout and the nickname do not, since both ask the hierarchy.
- **discord.js does not update its cache for a member edit or a permission overwrite.** `GuildMemberManager.edit`
  patches a clone and `PermissionOverwriteManager.upsert` returns before Discord's channel update arrives, while a
  channel edit is patched through `ChannelUpdate` as it returns — read out of their source, not assumed. So the
  member routes re-read with `force` after a timeout or a rename, `setMemberRoles` returns the member `roles.add`
  hands back, and the channel tools answer a lock with the state that was asked for.
- **An announcement pings only what was chosen, and nobody by default.** `announcementMessage` lets only `@everyone`
  or `@here` through `allowedMentions`, and `mentionProblem` asks Mention Everyone of the person and of the bot in
  that channel. `/announce` once let anybody with Manage Server ping everybody, which Discord itself would not have
  let them do; it goes through the same rule now.
- **Closing a ticket asks for the staff role**, as its Close button does for somebody else's ticket, so Manage Server
  can see the queue but not close it. The closer is the person signed in, fetched from Discord, because the
  transcript names them.

`/clear` is left out on purpose: deleting a hundred messages from a browser tab is a worse tool than doing it in the
channel, where they can be seen.
