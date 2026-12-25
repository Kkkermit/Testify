# Ticket transcripts live in Discord, and the dashboard reads them from there

Closing a ticket (its **Close** button, `/ticket close` or the **Tickets** screen) posts a transcript to the server's
transcript channel and deletes the ticket's channel. Testify writes the transcript itself, in
`src/lib/tickets/transcript.util.ts`, `transcriptImages.util.ts` and `transcriptHtml.util.ts`, and draws it the way
Discord drew the channel; nothing from a package renders it. Eight things about it are load-bearing:

- **The words stay in Discord.** The post carries one HTML file: a page anyone can open, with the transcript's data in a
  `<script type="application/json" id="testify-transcript">` block at its end. The bot's database keeps only what lists
  it (`TicketTranscript`: the ticket, who opened, claimed and closed it, where the post is, how many messages) and
  forgets that `TRANSCRIPT_LIMITS.keepDays` (30) after the ticket closed, through a TTL index. The privacy notice says
  so (`legal.messagesP2`, `legal.storedL5`, `legal.retentionL26`), and `ERASURE` anonymises the three people it names.
- **It keeps what the old transcripts showed**, read from what Discord sends rather than from what the bot remembers:
  nicknames, server avatars and role colours, who ran the slash command a bot answered, what a reply answers (even a
  message older than the transcript), a forwarded message's words and files, pins, joins, boosts and threads as
  notices, reactions, stickers, the buttons under a message and a Components V2 panel's layout, and an embed's author,
  thumbnail, image, footer and time. An embed's picture is kept by Discord's proxy address, since a bot that attaches
  its card names it `attachment://`.
  `tests/lib/tickets/transcript.test.ts` captures a ticket built by discord.js from Discord's own payloads.
- **Pictures are saved into the file at close** (`savePictures`), because Discord's links to a deleted channel's files
  stop working within a day. Only from Discord's hosts (`TRANSCRIPT_IMAGE_HOSTS`), only what its first bytes prove is
  a PNG, JPEG, GIF or WebP, scaled through Discord's media proxy, within `maxImageBytes` each, `imageBudgetBytes` in
  all and `imageDeadlineMs`. Each is written once, as a class in a `<style id="testify-pictures">` block, keyed by
  `imageKey` of its address; the reader takes back only rules that match `SAVED_IMAGE`. A picture that is not saved
  stays a link. When Discord refuses the file as larger than the server's upload limit, it is posted again without its
  pictures rather than not at all.
- **The dashboard reads the transcript from the post, never from a copy** (`readPostedTranscript`). It downloads only a
  file on the bot's own post, only from `cdn.discordapp.com` or `media.discordapp.net`, only up to `maxFileBytes`, and
  only data whose server and ticket match the record: anybody can post a file with the same name. A post deleted in
  Discord is a transcript gone, and the page says so rather than offering a retry.
- **Who may read one is who could read the post** (`mayReadTranscript`): somebody who can see the transcript channel,
  on top of the Tickets screen's own permission. Deleting one asks Manage Messages, server-wide at the route and in that
  channel, and deletes the post in Discord as well as the record, since forgetting the record alone would leave the
  words readable. A transcript in another server and one in a channel the reader cannot see both answer
  `transcript_not_found`, so neither says it exists; the list counts the ones it hides.
- **What people typed is never markup.** The file escapes every string through `escapeHtml`, carries a
  Content-Security-Policy that allows no script and fetches only saved pictures and Discord's, and escapes `<`, `>`,
  `&`, U+2028 and U+2029 in its data block so no message can end it. Spoilers open with a checkbox, not a script. The
  dashboard draws the same data with React through the shared `parseDiscordMarkdown`, and both link only through
  `safeHref` (`http` and `https`). `tests/lib/tickets/transcriptHtml.test.ts` holds the file to the renderer's own tags
  and attributes. Role colours are a mark beside a name on the dashboard, since a server's colours are not chosen to be
  read against its background; the file colours the name, as Discord does.
- **It fits in one upload, and is filed once.** At most `maxMessages` (1,000), newest kept; then the earliest are dropped
  until the data is under `maxDataBytes`, and the transcript says the earliest were left out. A ticket being closed
  cannot be closed again until it is done (`ticketClosing`), so a second press of **Close** or a close from the
  dashboard cannot file it twice; a transcript that could not be posted leaves the ticket open to be closed again.
  `requireTranscriptPostable` refuses the close first when the bot may not post in the transcript channel, but not when
  that channel has gone.
- **The post pings nobody** (`allowedMentions: { parse: [] }`), names the people in the transcript by the names they
  had when it closed, and links to the dashboard's page for it only when others can open the dashboard (`dashboardLink`).

Transcripts posted before Testify wrote its own are not listed on the dashboard; they are still in the transcript
channel.
