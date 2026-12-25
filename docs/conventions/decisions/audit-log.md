# The audit log: one post per event, in the channel chosen for it

`/audit-logging` and the dashboard's Audit log screen choose where 19 kinds of server event are posted. The events, their
groups and the rule for where each goes are in `shared/src/auditLog.ts`, so the panel, the page and the bot agree.

## Where a post goes

- **Event beats group beats main** (`auditChannelFor`), and a broken channel is never replaced by the main one. The
  main log may be open to more people than the channel chosen for bans, so `writeAuditLog` returning without a word when
  a channel is deleted or closed to the bot is the design, not a gap to fill: the post is lost. The panel, the page and
  a test each say which channel, and what the bot lacks there.
- **A save names only what changed.** `PATCH /audit-log` takes an `AuditLogPatch`, and `applyAuditLog` merges it into
  what is stored by then. `requireReach` checks every channel a write names, so when the page sent the whole form back,
  one deleted channel or one its manager could only read refused a save that ticked an event. The answer was to stop
  naming channels nobody touched, never to exempt this route from `requireReach`.
- **Two people changing two things both keep theirs.** A patch and the panel's menu both say which events were switched
  on or off, never which are on: a page or a menu opened before somebody else's change would otherwise put back what they
  switched off. The menu's own ticks, which Discord sends with the press, say what this person was shown. `changeAuditLog`
  changes only what it is given, in one update, and answers false, writing nothing, when the log was turned off since.
  The page lays edits not saved yet over what arrives meanwhile (`carryEdits`), so neither person's are lost there.
- **Only turning it on creates the record**, with `$setOnInsert`, so of two managers turning it on together the second
  changes what the first set up rather than wiping it. "Move the main channel" on an old panel is a different press from
  choosing the first one, and never turns back on a log that somebody turned off.
- **Everything on is stored as `all`.** `changeAuditLog` opens it up before taking an event out and closes a full list
  again, so a server that logs everything goes on to log events added later.

## What a post says

- **One renderer, `auditPost`.** The builders (`auditMessages`, `auditMembers`, `auditChanges`) return a plain
  `AuditEntry`, and `writeAuditLog` picks the channel, waits for who did it and sends it. A new event writes a builder
  and calls `writeAuditLog`, and never sends a message itself.
- **It fits whatever was typed.** Discord counts all the text in a Components V2 message together, 4,000 characters,
  and refuses the whole post past it, so a long edit would go missing exactly when it mattered. Quotes are cut after
  escaping, since escaping makes them longer, and the shorter one gives its room to the other.
- **A member the bot had not seen is posted only when Discord says what changed.** `GuildMemberUpdate` is also sent for
  a new avatar or a profile change, and with nothing to compare, each restart brought "Changed: Unknown" about people
  who had changed nothing. Discord writes an entry for a nickname, a role and a timeout, so `needsAct` holds the post
  back without one. It writes none for a boost, whose own date says it is new.
- **A person is `profileLink`, not a mention.** The post pings nobody, so Discord does not send who a mention is about
  with it, and a phone that has not met them shows "@unknown-user".
- **Names and typed text are escaped or in a code box, and nobody is pinged.** A line's `value` is markdown the bot
  wrote, so a name goes into one through `oneLine`, `named` or `personText`. `escapeMarkdown` adds small print (`-#`),
  which discord.js leaves alone and a quoted message could use to look like the bot's own footer.
- **A honeypot's catch is one post** (`honeypotCaught`), and while `honeypotCatch` is on and its channel can be posted
  in, the ban, the leaving, the unban and the deletions it sets off are not posted beside it. `expectCatch` names the person as the ban is asked for,
  in memory, until five seconds after the unban, and `writeAuditLog` asks `toldByCatch` before it posts about them. The
  rest of it keeps anybody else's act from going missing. Those posts wait to hear that the catch went through, and go
  up as usual when Discord refused it or a moderator's ban stood. The ban, the leaving and the unban are each left out
  once, and never when Discord's own entry says somebody else did it. Cleared messages the bot had never seen are
  posted, since it cannot tell whose they were. A server that picked its own events before the catch had one keeps its
  list, so the panel and the page say where to turn it on (`catchHasNoPost`).
- **An invite the honeypot made is never posted**, created or deleted, whether or not the catch went through, because
  whoever read the code in the log could use it before the person it is for. `expectWayBack` is told as the invite is
  asked for, since Discord can announce one before it answers with it. The newest 1,000 are known, in memory, for a day
  longer than one lasts. After a restart they are forgotten, so one used after that is posted as deleted, by when its
  code no longer works. One somebody else deletes is posted.
- **An unknown is said, not guessed.** A message the bot never saw arrives as a partial, and its post says so.
  An edit the bot did not see the start of counts only within a minute of Discord's edit time, because Discord sends the
  same event when a link's preview loads or a message is pinned.

## Who did it

- **From `GuildAuditLogEntryCreate`, never a request.** Discord sends each of its own audit entries to a bot holding
  View Audit Log. `auditActs` keeps five seconds of them per server, in memory only, and `actFor` waits at most
  `ACT_WAIT_MS` for the one with the right action and target. A raid's worth of bans would otherwise be a request each.
- **An entry has to be about the same change, not only the same person.** `AuditSource.changed` names what changed in
  Discord's own words, and what it became for a name, a nickname, a role or somebody's permissions in a channel. Without
  it, an entry no post is about (a forum's tags, a second entry for one save) stayed behind and named its author for the
  next person's change a moment later. An entry that does not say what changed is taken at its word.
- **Nobody else waits for it.** Roles on join, the welcome and the raid check go ahead while the log is held back.
- **Who deleted a message is named only when nothing else fits.** Discord writes no entry when somebody deletes their
  own message, and counts repeats on an entry it already wrote. So `deleterOf` waits the whole time and names somebody
  only when one deletion and one entry fit each other; a deleted message whose author the bot never knew counts as a
  rival. Two different people who could each have done something means nobody is named.
- **A kick or a ban is not a leave.** A leaving whose entry is a kick or a ban is titled so, with the moderator and the
  reason. When the bot acted for somebody, its reason already starts with their name.

## The buttons under it

- **A post is pressable by anybody who can read the channel, for ever**, so `buttons/auditPost.ts` asks
  `checkContextMenu` of whoever presses: the matching command's switches, their permission and the bot's. It reads
  whether the person is still there, or still banned, again, and answers only to the one who pressed. The forms are the
  [right-click actions'](right-click-actions.md) own, and Unban goes through `unbanUser`.
- **A link button needs an address Discord takes.** It refuses the whole message over one link to `localhost`, so
  `dashboardLink` gives none unless another machine could open it, and none for a screen that is switched off.

## The test

`Send a test` and `POST /audit-log/test` post one sample in every channel in use and answer for each, from
`sendAuditLogTest`. A `reason` of null on one that did not arrive means the channel is gone. It is limited like a
[test post](../dashboard/test-posts.md), three a minute per person per server, and `checkAuditTest` is one allowance for
both, since nothing else limits how often a button is pressed. The dashboard's is audit-logged as `audit-log.test`.
