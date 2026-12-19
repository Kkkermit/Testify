# Ticket transcripts live in Discord, and the dashboard reads them from there

Closing a ticket (its **Close** button, `/ticket close` or the **Tickets** screen) posts a transcript to the server's
transcript channel and deletes the ticket's channel. Testify writes the transcript itself, in
`src/lib/tickets/transcript.util.ts` and `transcriptHtml.util.ts`; nothing from a package renders it. Six things about it
are load-bearing:

- **The words stay in Discord.** The post carries one HTML file: a page anyone can open, with the transcript's data in a
  `<script type="application/json" id="testify-transcript">` block at its end. The bot's database keeps only what lists
  it (`TicketTranscript`: the ticket, who opened, claimed and closed it, where the post is, how many messages) and
  forgets that `TRANSCRIPT_LIMITS.keepDays` (90) after the ticket closed, through a TTL index. The privacy notice says
  so (`legal.messagesP2`, `legal.storedL5`, `legal.retentionL26`), and `ERASURE` anonymises the three people it names.
- **The dashboard reads the transcript from the post, never from a copy** (`readPostedTranscript`). It downloads only a
  file on the bot's own post, only from `cdn.discordapp.com` or `media.discordapp.net`, only up to
  `maxFileBytes`, and only data whose server and ticket match the record: anybody can post a file with the same name.
  A post deleted in Discord is a transcript gone, and the page says so rather than offering a retry.
- **Who may read one is who could read the post** (`mayReadTranscript`): somebody who can see the transcript channel,
  on top of the Tickets screen's own permission. Deleting one asks Manage Messages, server-wide at the route and in that
  channel, and deletes the post in Discord as well as the record, since forgetting the record alone would leave the
  words readable. A transcript in another server and one in a channel the reader cannot see both answer
  `transcript_not_found`, so neither says it exists; the list counts the ones it hides.
- **What people typed is never markup.** The file escapes every string through `escapeHtml`, carries a
  Content-Security-Policy that allows no script and fetches only Discord's pictures, and escapes `<`, `>`, `&`, U+2028
  and U+2029 in its data block so no message can end it. The dashboard draws the same data with React through the
  shared `parseDiscordMarkdown`, and both link only through `safeHref` (`http` and `https`). Spoilers stay hidden until
  pressed. `tests/lib/tickets/transcriptHtml.test.ts` holds the file to the renderer's own tags and attributes.
- **It fits in one upload.** At most `maxMessages` (1,000), newest kept; then the earliest are dropped until the data is
  under `maxDataBytes`, and the transcript says the earliest were left out. A file Discord refused would lose the whole
  transcript.
- **The post pings nobody** (`allowedMentions: { parse: [] }`), names the people in the transcript by the names they
  had when it closed, and links to the dashboard's page for it only when the dashboard is on (`dashboardUrl`).

Transcripts posted before Testify wrote its own are not listed on the dashboard; they are still in the transcript
channel.
