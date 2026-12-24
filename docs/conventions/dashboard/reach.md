# Nothing on the web reaches further than Discord would

Manage Server is what opens a server's screens, or a grant from its admins one screen at a time, and neither is what
Discord asks for most of what those screens do.
The dashboard once let a Manage Server manager kick, ban, warn and hand out roles, because the bot has those rights
and was doing it for them. `src/api/middleware/reach.ts` holds the rule, and five things about it are load-bearing:

- **An action asks what its command asks.** `requirePermission` sits on the route: Kick Members for a kick, Ban
  Members for a ban or a lifted softban, Moderate Members for warnings and the punishments they escalate to, Manage
  Roles for roles on join, level rewards and the verified role, Manage Nicknames for the bot's nickname, and
  Administrator for setting a balance or a level, which is what `/give` asks — a level hands out its role rewards. A
  new write that does more than change the bot's own settings takes the permission its command already declares.
  Where the command declares `botPermissions` and nothing else checks them first, `requireBotPermission` asks the
  bot's own, so a rename or a ban of somebody who left is refused by name rather than failing halfway at Discord.
- **So does a read of anything Discord itself would hide.** `/case list` and `/warn list` ask Moderate Members, so
  `GET /cases` and `GET /warnings` do; a member's page leaves out their warnings without it and their softban
  without Ban Members (`holdsPermission`), and the dashboard's own records of warnings, timeouts, kicks and bans
  (`AuditAudience`) are left out of the overview, `/audit` and `/changes` the same way. Discord shows its audit log
  only to View Audit Log, so `/changes` asks the reader's, not just the bot's, and says which one was missing
  (`discordWithheld`, `moderationWithheld`).
- **A channel its person cannot see is named nowhere.** `/channels` keeps such a channel's id with `name: null`, so
  a setting pointing there reads as "a channel you can't see" rather than as deleted, and no picker offers it
  (`seenChannels`, `channelLabel`). Channel tools leave it out and answer an id for it exactly as a missing one, and
  insights leave it off the top channels. `readerSees` is the one rule: discord.js does not drop a member's other
  permissions in a channel they cannot view, as Discord does, so Manage Channels there is asked beside View Channel.
- **Every channel and role a write names is checked, whatever the route.** `requireReach` runs on every write under
  `/guilds/:guildId/*` and walks the body for snowflakes under a key naming a channel, category or role: each must
  be in this server, and a channel must be one its person can see — and post in, when the key is singular and the
  bot will post there. Without it a manager could aim this server's welcome text at another server's channel by
  id. Keying on names means a new field is covered with no edit, which is the point; a field whose name does not
  say channel or role is not. A refusal to post names the channel, but only past the check that its person can see it.
  A form with several channels sends only the ones that changed, or one that was deleted since refuses the whole save
  ([the audit log's PATCH](../decisions/audit-log.md)). It walks no deeper than `MAX_DEPTH`: a body nested ten thousand deep overflowed the
  stack, and a deeper one is now a 400.
- **A role the bot hands out sits below its person's own highest role** (`requireGrantable`), as Discord's own
  Manage Roles rule does, unless they own the server — and never above the bot, never managed, never `@everyone`,
  even for the bot's owner. Boost roles, ignore lists and DJ roles are never handed out, so they only need to exist.

- **The page says so before the server has to.** The overview carries `yourPermissions`, which of
  `READER_PERMISSIONS` its reader holds, from the same `holdsPermission` the routes ask, so the two cannot disagree.
  A screen asks `useLacks` and draws `NeedsPermission` — "You need the Ban Members permission in this server to use
  this." — where the control would be, and a read that asks a permission waits on `useHolds`, so nothing is sent only
  to be refused. The member directory names each action it leaves out and the permission it needs
  (`withheldActions`), and the server picker says which servers are listed and why. The routes are still the boundary;
  this is the page telling the reader first.

A refusal names what was missing and comes before anything is read. `tests/api/reach.test.ts` covers each rule and
`tests/api/accessWalk.test.ts` builds the real app and asks every route as somebody signed out, somebody in the
server who can neither manage nor moderate it and somebody not in it; a route added without its gate fails the build.
Somebody given two screens must reach exactly the routes in `GRANTED`, so widening what a screen opens is a line in
that list. It also asks
every server route as a manager holding Manage Server and nothing else, and the routes that refuse them must be
exactly `ASKS_MORE`, so gaining or losing a gate is a line in that list. Every write is sent a body nested ten
thousand deep and one aimed at `Object.prototype`, and none may crash or pollute anything. The gate list and the
deep body were proved to go red; nothing merges a body into an object today, so the pollution check has nothing to
break yet.

**What is deliberately not narrowed.** A manager sees every sticky, scheduled message, giveaway, idea and open ticket
the bot keeps in the server, including ones in channels they cannot see, because `/sticky-message`, `/schedule`,
`/giveaway` and `/ticket` show them to Manage Server too, and Manage Server can point the bot anywhere already.
Narrowing those is a change to the commands as well, not to the dashboard alone.

**The page asks too, and never trusts the guild list it was given.** `RequireGuild` wraps every
`/guilds/:guildId/*` screen and draws nothing until the overview answers; signed out, not a member or without
Manage Server sends the reader to `/guilds` with a notice, and any refusal later re-asks, so losing the role
mid-session ejects. A refusal about one action — `missing_permission` — re-asks and finds access intact, so a
manager without Kick Members stays where they are. `useRecheckOnRefusal` is the one mechanism both gates share.
