# Discord ticket bot source code

Testify's tickets are a button in a channel. Press it and the bot opens a private channel that only you and the staff
role can see, with buttons to claim, lock, add people and close. Closing files a transcript: one HTML file with
the conversation and its pictures, up to the last 1,000 messages, that opens in any browser. It is written in TypeScript for discord.js 14, and is
MIT-licensed.

Set it up with `/ticket setup`, or on the dashboard's **Tickets** screen.

## Where the code is

| Part                                      | File                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The command                               | [`ticket.command.ts`](../../src/commands/tickets/ticket.command.ts)                                                                                    |
| What each button does                     | [`src/buttons/ticket.ts`](../../src/buttons/ticket.ts)                                                                                                 |
| Opening, claiming, locking and closing    | [`ticketFlow.util.ts`](../../src/lib/tickets/ticketFlow.util.ts)                                                                                       |
| Reading a channel into a transcript       | [`transcript.util.ts`](../../src/lib/tickets/transcript.util.ts)                                                                                       |
| Saving its pictures, and writing the page | [`transcriptImages.util.ts`](../../src/lib/tickets/transcriptImages.util.ts), [`transcriptHtml.util.ts`](../../src/lib/tickets/transcriptHtml.util.ts) |
| What is kept in the database              | [`tickets.schema.ts`](../../src/database/models/tickets.schema.ts)                                                                                     |

## Opening one

A ticket is an ordinary text channel with its own permissions:

```ts
const permissionOverwrites: OverwriteResolvable[] = [
	{ id: setup.everyoneRoleId, deny: [PermissionFlagsBits.ViewChannel] },
	{ id: guild.client.user.id, allow: TALK_IN_TICKET },
	{ id: owner.id, allow: TALK_IN_TICKET },
	// …and the staff role, which can also manage messages
];
```

The bot's own line matters. Without it, a bot that is not an administrator hides the channel from itself.

Each person gets one open ticket. People double-click, so the bot remembers who it is opening a ticket for and turns the
second press away. If the channel is made but its first message cannot be sent, the channel is deleted
again, because nobody could ever close it.

## Claiming one

Two members of staff press **Claim** at the same moment. The check and the change are one update, so one of them wins:

```ts
Ticket.findOneAndUpdate(
	{ channelId, isClaimed: false },
	{ $set: { isClaimed: true, claimedById: moderatorId } },
	{ returnDocument: "after", lean: true },
);
```

## Transcripts that still work next month

The usual way to save a ticket is to copy the messages and link the pictures. Those links die: once a channel is
deleted, Discord stops serving its files, and a transcript from last month is a page of broken images.

Testify downloads the pictures while the ticket is closing and writes them into the HTML file. It only fetches from
Discord's own addresses, checks that each file really is a picture, and stops at a size limit, so the file stays small
enough for Discord to take. If the finished file is too big for the server to upload, it is sent again with the pictures as links.

Everything people typed is escaped, and the file allows no scripts, so a message containing HTML shows as text.

The conversation itself is not kept in the database. The file lives in your server's transcript channel, and the
dashboard reads it from there, only for somebody who can see that channel, or the bot's owner.
[The full design](../conventions/decisions/tickets.md) explains the rest.

## Use it

[Add the running bot](../new-here.md), or [run your own copy](../setup.md). If tickets are all you want, `DISABLED_FEATURES`
[switches the rest off](switching-features-off.md).
