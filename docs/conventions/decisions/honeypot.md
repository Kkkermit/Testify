# The honeypot removes whoever posts in the trap, and gives them a way back

`/honeypot` and the **Honeypot** screen. Members read the warning and stay out; spam bots and hacked accounts post in
every channel they can see. Eleven things about it are load-bearing:

- **A catch is a ban and an unban straight after, never a lasting ban**, because the person whose account was used did
  nothing wrong. It deletes what they posted anywhere in the server over the chosen hours, which a kick cannot.
- **A channel anybody uses is refused** (`refuseUsedChannel`), because picking #general would remove everybody who talks.
  Refused are the rules, system, community updates and safety channels, a channel another feature works in (`placesOf`),
  and one where `HONEYPOT_LIMITS.busyPosters` members without the chosen permission posted in the last day, its threads
  included. It is checked when the channel is picked and again when the trap is turned on, and it needs Read Message
  History, without which a busy channel reads as an empty one.
- **A trap another feature uses removes nobody** (`otherFeatureIn`). Counting, or anything else in `placesOf`, can be
  pointed at a live trap by its own command, panel, page, the setup checklist or a restored backup, so it is checked
  where people are removed rather than in each of those. It is asked for a message that would otherwise be a catch and
  again just before the ban, about 7 ms each time, and the message is left to that feature. `honeypotState` says which
  feature it is on the panel and the page.
- **The order of a catch** (`softbanPoster`): the invite, the DM, the record, the ban, the unban, then the case. The DM
  comes before the ban because the bot cannot reach somebody it shares no server with. The softban is recorded with
  an end a minute away before the ban is given, so `softbanExpiry` lifts it if the bot stops in between or Discord
  refuses the unban. A refused ban takes back the invite, the DM and the record. When Discord gives no answer at all
  it is asked whether the ban stands (`giveBan`); if that is not answered either, the record is left for the job, which
  lifts the ban if there is one. A catch cut short by a restart is
  lifted but gets no case, and one cut short between the DM and the ban leaves them in the server with the DM.
- **A moderator's ban stands** (`banAndLift`, `liftHoneypotBan`). Every ban, softban and unban Testify gives one person
  goes through `banInOrder`, so a `/ban` or `/softban` at the same moment waits for the catch or is seen by it. A ban
  given by hand is looked for just before the honeypot's, and the unban, here and in `softbanExpiry`, lifts only a ban
  whose reason starts with the honeypot's own words. If Discord does not say whether somebody is banned, nobody is
  banned. **What is left:** a ban given by hand, or by another bot, within a request or two of the honeypot's own can
  still be lifted: one just after it if Discord keeps the first ban's reason, or one just before it if Discord takes the
  latest. Which it does is undocumented and has not been checked against a live server.
- **What is true is asked again at the last moment.** Membership comes from Discord, because a message sent just before
  somebody was removed puts them back in discord.js's cache. The trap's settings are read again after the DM, so
  turning it off, moving it or letting somebody through takes effect on a catch under way. A message older than the
  warning is ignored, because Discord hands over late what was posted while the bot was disconnected. So is one older
  than its author's latest join, and the claim on somebody (`beingRemoved`) ends before their case is written, so
  coming back and posting again is a new catch.
- **One catch is one audit log post**, which takes the place of the ban, the leaving, the unban and the deletions, and
  the invite is never posted ([audit-log.md](audit-log.md)). It is written after the ban, so a catch that was taken back is never announced.
- **It runs before every other message handler** (`order: -1`) and stops the rest, so a caught message earns no XP,
  runs no command and counts towards nothing. Somebody the bot cannot ban has their message deleted instead, and is
  logged once.
- **The invite leads somewhere everybody can see, never into the trap** (`landingChannel`), works once and lasts seven
  days. Without one the DM says to ask for a new one. The invite tracker credits it to nobody
  ([invites.md](invites.md)).
- **The panel's button says on or off, never "the other one"**, so two managers pressing it at once agree.
- **There is only ever one warning.** Changes to a server's trap run one at a time (`inOrder`): turning on posts it,
  rewording edits it, moving posts the new one before the old is deleted, and turning off deletes it. A save that fails
  takes back what it posted.

**Setting it up asks Ban Members as well as Manage Server**, on the command, on every panel press and on the dashboard's
writes, because somebody who could not `/ban` must not be able to arrange one.
