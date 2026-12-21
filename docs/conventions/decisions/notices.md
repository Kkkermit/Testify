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
- **A thumbs up is one per person, lives as long as its notification, and only the owners see who.** Every notification
  that is up carries 👍 on the board (`noticeBoard`, pressed through `buttons/noticeAck.ts`, which anybody shown the
  board may press) and on the dashboard's Notifications page (`POST /api/notices/:noticeId/ack`); one waiting to go up
  or ended has none, and the claim refuses it. Nobody has to press it, and there is no undo. `noticeacks` holds
  `{ noticeId, userId, at }` with a unique index on the pair, and `claimNoticeAck` inserts and lets that index refuse a
  second, so two presses at once count once whichever surface they came from; a second press in Discord is told
  privately, and the dashboard shows it as given. Each row's `expiresAt` is its notification's `endsAt`, so the same
  kind of TTL takes both together, `updateNotice` moves it when the end moves, and `deleteNotice` deletes them with
  their notification; the claim reads the notification again after its write, so a removal or a new end that crossed it
  cannot leave one behind. A slash run of `/bot-notifications` is private, so it shows the reader the ones they gave; a
  prefix run answers where the channel sees it, so it shows counts only, and a redraw tells which it is from the
  message's own flags (`pressedPrivately`), never from memory. On an owner's board the button carries their id, so a
  press by anybody redraws it with their controls while they are still an owner. Readers see how many; only the owners
  see who — on the notification's own screen in Discord and in the owner console — the newest `NOTICE_LIMITS.ackNames`
  by name from Discord, or by id where Discord no longer knows the account. It is the reader's own, like marking them
  read, so it writes no audit record. Delete my data deletes them (`ERASURE`), and the privacy notice says how long they
  are kept (`legal.storedP3`, `legal.retentionL17`).

On the dashboard, `NoticeBanner` sits above every screen in `AppShell` while anything is unread and never on
`/notifications`, which marks them read once they are on screen and keeps the "New" badges from its first answer, so
they do not vanish while being read.
