# Adding an event

```ts
// src/events/create/guildCreate.event.ts
import { defineEvent } from "@core/event";

export default defineEvent({
	name: "guildCreate",
	once: false,
	async run(client, guild) {
		client.logger.info({ guildId: guild.id }, "[GUILD] Added to a server.");
	},
});
```

**The client comes first, then the event payload.** `defineEvent` is generic over the event name, so the payload
is correctly typed for whichever event you named — and a handler whose parameters are in the wrong order is a
compile error. In the original JS bot two features were silently dead for exactly that reason.

Group it into `ready/`, `command/`, `community/`, `create/`, `logging/` or `message/`. Any depth under
`src/events/` is scanned. `message/` holds only message handlers, which the loader registers differently, so an
event about messages that is not one — the starboard's reactions and deletes — goes in `community/`.

**A message handler that posts unasked checks `canPostNow` first**, naming what the post needs beside Send Messages, and
says nothing where it may not: anybody can write in a channel the bot can only read, and there is nobody to tell.
`isSendable()` asks only the channel's type. The check goes before anything the post replaces, and never before the
handler's own work: a treasure is still paid and a link still warned for. `replyTemporarily` checks for itself. A
refusal that gets past it, such as a permission taken away in between, is a `warn` naming the server and channel.

**A message handler is not run while the database is away**, unless it sets `withoutDatabase: true` because it reads
nothing there. One that keeps failing is logged through `ErrorThrottle` rather than once a message.

`once: true` for start-up work. Never register a handler both in a file and by hand elsewhere — the original
did, so every signal fired twice. An event that belongs to a feature a host can switch off is declared under it by its
file name, without `.event.ts`.
