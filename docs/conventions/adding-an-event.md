# Adding an event

```ts
// src/events/create/guildCreate.event.ts
import { defineEvent } from "@core/event";

export default defineEvent({
	name: "guildCreate",
	once: false,
	async run(client, guild) {
		client.logger.info({ guildId: guild.id }, "[GUILD] Joined a new server");
	},
});
```

**The client comes first, then the event payload.** `defineEvent` is generic over the event name, so the payload
is correctly typed for whichever event you named — and a handler whose parameters are in the wrong order is a
compile error. In the original JS bot two features were silently dead for exactly that reason.

Group it into `ready/`, `command/`, `community/`, `create/`, `logging/` or `message/`. Any depth under
`src/events/` is scanned. `message/` holds only message handlers, which the loader registers differently, so an
event about messages that is not one — the starboard's reactions and deletes — goes in `community/`.

`once: true` for start-up work. Never register a handler both in a file and by hand elsewhere — the original
did, so every signal fired twice. An event that belongs to a feature a host can switch off is declared under it by its
file name, without `.event.ts`.
