# Mod mail relays both ways through direct messages, and keeps none of the words

`/modmail` and the **Mod mail** screen pick a staff-only channel, a role to ping when a conversation opens, and
whether replies are signed by name. A member starts one with `/modmail open`, or by messaging the bot and picking the
server from `offerPanel`; each gets a public thread in that channel. Five things about it are load-bearing:

- **One open conversation per person, across every server.** A direct message has to go somewhere, and a partial
  unique index on `{ userId }` for open conversations is what makes "the one that is open" a single answer. The claim
  goes before the thread is made, and a thread that cannot be made gives the claim back (`dropConversation`).
- **Nothing anybody wrote is stored.** `modmailthreads` holds the server, the member, the thread, whether a reply is
  owed and when it opened and closed; the words live in the thread and the direct messages. A closed conversation
  expires after `MODMAIL_LIMITS.keepDays` (90). The privacy notice says so (`legal.messagesP4`, `legal.retentionL19`),
  and a direct message in an open conversation is neither posted to the operator's DM log nor kept for the owner
  console — `directMessageLog` asks `openConversationOf` first.
- **Both handlers run after the prefix commands** (`modmailDirect` at 11, `modmailReplies` at 15), so a command typed
  in a direct message or in the thread runs rather than being sent on. A staff message starting with
  `MODMAIL_NOTE_PREFIX` (`//`) stays in the thread. A thread that is gone or locked ends its conversation on the next
  message from the member, so staff closing it by hand cannot leave somebody writing into nothing.
- **Every relay goes out with `allowedMentions: { parse: [] }`**, and the opening post pings only the chosen role,
  never `@everyone`, which `applyModmailSettings` refuses as a ping role. Closing asks Manage Messages on the button,
  the command and the dashboard's route (`ASKS_MORE`).
- **The dashboard lists and closes conversations only for a reader who can see the channel** (`readerSees`), as
  Discord would hide its threads; otherwise the list answers `visible: false` and the page says why. Offering the servers in a
  direct message reads the member cache first and fetches at most `maxServersOffered` more, once per
  `offerEveryMinutes` until a conversation closes, because each fetch is a request to Discord.
