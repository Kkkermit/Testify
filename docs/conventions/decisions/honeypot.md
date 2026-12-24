# The honeypot removes whoever posts in the trap, and gives them a way back

`/honeypot` and the **Honeypot** screen. Members read the warning and stay out; spam bots and hacked accounts post in
every channel they can see. Seven things about it are load-bearing:

- **A catch is a ban and an unban straight after, never a lasting ban**, because the person whose account was used did
  nothing wrong. It deletes what they posted anywhere in the server over the chosen hours, which a kick cannot.
- **A channel anybody uses is refused** (`refuseUsedChannel`), because picking #general would remove everybody who talks.
  Refused are the rules, system, community updates and safety channels, a channel another feature works in (`placesOf`),
  and one where `HONEYPOT_LIMITS.busyPosters` members without the chosen permission posted in the last day. It is
  checked when the channel is picked and again when the trap is turned on, and it needs Read Message History, without
  which a busy channel reads as an empty one.
- **The order of a catch** (`softbanPoster`): the invite, the DM, the record, the ban, the unban, then the case. The DM
  comes before the ban because the bot cannot reach somebody it shares no server with. The softban is recorded with
  an end a minute away before the ban is given, so `softbanExpiry` lifts it if the bot stops in between or Discord
  refuses the unban. A refused ban takes back the invite, the DM and the record. A catch cut short by a restart is
  lifted but gets no case.
- **Whether they are a member is asked of Discord, not the cache.** A message sent just before somebody was removed puts
  them back in discord.js's cache, and acting on it would remove them twice. A ban a moderator gave in the meantime is
  looked for too, because the unban would lift it.
- **It runs before every other message handler** (`order: -1`) and stops the rest, so a caught message earns no XP,
  runs no command and counts towards nothing. Somebody the bot cannot ban has their message deleted instead, and is
  logged once.
- **The invite leads somewhere everybody can see, never into the trap** (`landingChannel`), works once and lasts seven
  days. Without one the DM says to ask for a new one. The invite tracker credits it to nobody
  ([invites.md](invites.md)).
- **There is only ever one warning.** Changes to a server's trap run one at a time (`inOrder`): turning on posts it,
  rewording edits it, moving posts the new one before the old is deleted, and turning off deletes it. A save that fails
  takes back what it posted.

**Setting it up asks Ban Members as well as Manage Server**, on the command, on every panel press and on the dashboard's
writes, because somebody who could not `/ban` must not be able to arrange one.
