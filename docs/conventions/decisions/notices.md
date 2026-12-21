# The owners' notifications are mentioned once, and only the owners change them

`/bot-notifications` and the dashboard's **Notifications** page show what the bot's owners want everybody to know —
music being down, say. The owners post, edit and remove them from the same command's panel and from the owner
console's Notifications tab (`/owner?tab=notifications`), both through `src/lib/notices/`. Seven things about it are
load-bearing:

- **Only `DISCORD_OWNER_IDS` can change one, on either surface.** The panel's handler is `ownerOnly` and also asks
  `client.isOwner` on every press and every form, so a panel somebody else can reach changes nothing; everybody else
  is shown the board without its controls. The web routes sit under the owner router and answer 404.
- **Each new notification is mentioned once, after a command has answered, never instead of it.**
  `mentionNoticesAfterCommand` runs at both dispatch sites without being awaited: a private follow-up on a slash
  command, a reply that tidies itself away on a prefix one. Somebody is told only when the newest notification was
  published after they last read or were told (`readerState`), and an in-memory note (`told`, bounded) keeps a burst
  of commands from asking the database each time. A hint that cannot be given — a command that answered with a form —
  is not recorded, so the next command tries again.
- **Editing tells nobody again; Tell everybody again does.** `publishedAt` moves only when a notification is posted
  and on `notifyAgain`, so fixing a typo does not interrupt everybody who already read it, and music coming back can.
- **At most `NOTICE_LIMITS.maxActive` (5) are up or waiting at once.** The owners' board shows every one whole in one
  Components V2 message, five at their longest stay inside Discord's 4,000 characters (a test pins it), and a sixth is
  refused on both surfaces. Every post goes out through `withoutPings`, so `@everyone` in a notification pings nobody.
- **One can wait to go up, and can take itself down.** A `publishedAt` in the future is a scheduled one, and
  `liveNotices` keeps it from readers, from the hint and from the dashboard's feed until then, so nobody is told before
  it goes up; the owners' lists show it marked, with **Post now** in place of **Tell everybody again**. `endsAt` carries
  a TTL index, so MongoDB deletes one once it passes, and every read filters on it as well because the sweep runs a
  minute or so late. `noticeTimingBlocked` in `@testify/shared` is the one rule — at most `maxAheadDays` ahead, at most
  `maxUpDays` up, an end after the start — and the start of one already up cannot move, because moving it would take
  it down until then. Discord takes lengths (`2h`, `3d`, as `/remind` does) and the dashboard a time in the reader's
  own zone; how long it stays up counts from when it goes up while it waits, and from now once it is up, on both.
- **A reader is two times and nothing else.** `noticereaders` holds a user id, when they last read the notifications
  and when they were last told about one, and expires `NOTICE_LIMITS.readerDays` (90) after the later of the two. The
  privacy notice says so (`legal.storedP3`, `legal.retentionL17`).
- **A thumbs up is one per person, goes with its notification, and only the owners see who.** Anybody shown the board
  may press 👍 on one that is up (`buttons/noticeAck.ts`, `POST /api/notices/:noticeId/ack`). `claimNoticeAck` lets
  the unique index on `{ noticeId, userId }` refuse a second from either surface, and checks the notification is still
  there after its write. Each row's `expiresAt` is its notification's `endsAt`, which `updateNotice` moves and
  `deleteNotice` clears with it; a cleanup that failed or edits that crossed a claim can still leave one out of step,
  so every 15 minutes `sweepNoticeAcks` matches each end to its notification's and deletes any whose notification has
  gone. Only a private message, read from its
  flags (`pressedPrivately`), shows somebody their own, an owner's controls or who gave one, and who only to an owner.
  Delete my data waits for their writes on the way (`noticeWritesSettled`). Like marking them read, it writes no audit
  record; `ERASURE` and `legal.storedP3`/`retentionL17` cover it.

On the dashboard, `NoticeBanner` sits above every screen in `AppShell` while anything is unread and never on
`/notifications`, which marks them read once they are on screen and keeps the "New" badges from its first answer, so
they do not vanish while being read.
