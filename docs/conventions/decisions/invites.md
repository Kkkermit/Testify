# Invite tracking credits an invite only when it can tell, and never guesses

`/invites` and the **Invites** screen record which invite each member joined with, and rank inviters by the members
who stayed. Five things about it are load-bearing:

- **A join is told apart by comparing every invite's use count before and after it** (`newUses` in
  `@testify/shared`). Exactly one invite that went up is the one; an invite that vanished is one Discord deleted on
  its last use; anything else — two that went up, or nothing seen since a restart — is recorded as unknown, because a
  wrong guess credits somebody with a member they never brought. Joins in one server are compared one at a time
  (`inOrder`), so two at once cannot read the same "before". People who join together all show in the first look, so
  the uses left over are kept for the joins after it (`crowds`): one invite is credited with its whole crowd, and a
  crowd on several is unknown until each of its uses is matched. An invite past its end is left out of the comparison,
  since it vanishes the same way.
- **An invite the bot made is credited to nobody.** The honeypot sends whoever it removes a one-use invite of the
  bot's own, so a rejoin through one is recorded with its code and no inviter, and announced as the bot's.
- **The counts live in memory and are read once at start-up** (`primeInvites` in `ready/primeInvites.event.ts`, in
  turn, because each read is a request to Discord), and kept current by `inviteCreate` and `inviteDelete`. Discord lists
  a server's invites only to Manage Server, so the switch refuses to turn on without it. The intent is `GuildInvites`,
  which is not privileged.
- **A join is a member record, and it expires.** `invitejoins` keeps the member, the inviter, both usernames, the code
  and when they left, for `INVITE_LIMITS.keepDays` (365) under a TTL, and `purgeGuild` takes it all. The privacy
  notice says so (`legal.storedL18`, `legal.retentionL20`). Delete my data removes the person's joins and takes their
  name off the joins their invites brought.
- **The announcement pings nobody** (`allowedMentions: { parse: [] }`), and the board ranks by members who stayed, so
  a burst of joins that left again cannot top it.
