# Warnings escalate, and every surface escalates the same way

A server can say what each warning does: `WarnStep` in `shared/src/warnings.ts` is a plain warning, a timeout
from a fixed list of lengths, a kick or a ban, and the list is stored per server in `warnpunishments`.
`issueWarning` in `src/lib/moderation/warnActions.util.ts` is the **one path** a warning takes — `/warn create`,
the dashboard and the link filter all call it — so a second warning mutes whichever surface gave it. Six things
about it are load-bearing:

- **The Nth warning takes the Nth step, and past the end the last step repeats** (`stepFor`). A fifth warning on
  a four-step list is not a free pass. N is counted by `recordWarning` from the very write that adds the warning,
  so two warnings given at once count two and three rather than both counting two.
- **The DM goes before the step**, because a member who has been kicked or banned can no longer be messaged. It names
  the punishment only when `stepBlock` finds nothing in its way, and is edited if Discord refuses it all the same. The
  link filter warns `quietly`, saying so in the channel instead, but still messages somebody it punishes, or a ban would
  come with no word and no way to appeal.
- **A timeout step never cuts short a longer timeout** somebody is already in, which Discord would let it do. It answers
  `longer`, so no case is recorded and the member is not told of a timeout they were not given.
- **A step that cannot be carried out does not fail the warning.** The warning is recorded, and `applyWarnStep`
  answers with a `WarnProblem` code — `left`, `outranked`, `longer` or `refused` — that each surface words for itself:
  `warnProblemText` in English for Discord, a translation key on the dashboard.
- **The panel puts the warning number in every option's label**, so a step costs two components rather than
  three and ten of them fit Discord's 40 with room to spare. The test counts them.
- **A warning can stop counting, and nothing is deleted when it does.** A server may pick `expireAfterDays` from
  `WARN_EXPIRY_DAYS`, and `countsSince` is the one boundary: `issueWarning` counts only the warnings on or after it,
  and `warningExpired` marks the older ones in `/warn list`, `/warn info` and on the dashboard, so a list can never
  disagree with the step a warning took. A record from before the window existed, or one with a length the panel does
  not offer, counts every warning (`expiryOf`). The put body may leave the window out, which keeps what is stored.

**Each warning stores the step it took**, as `step` and `stepProblem` on the entry, written after the step runs, so
`/warn list`, `/warn info` and the dashboard say what a warning did rather than guessing from today's list, which
may have changed since. Records written before the field existed read as a plain warning (`storedStep`), and a step
that was refused reads as not carried out rather than as done. The dashboard's list shows the five most recent
and hides itself when there are none; a search by name, ID or `<@mention>` (`warningMatches`, ID exact and name
anywhere in the stored username) pages through one person's warnings instead.

Kick and ban reach the dashboard through `kickMember` and `banUser` in `sanctions.util.ts`, the same functions
`/kick` and `/ban` call. **The username or Discord ID typed back is the confirmation, and the server compares it**
(`confirmsName`), so a hand-written request cannot skip it. A ban reaches somebody who has already left, which a
kick cannot. Editing, removing and clearing warnings on the web keep the role hierarchy check while the member is
still in the server — stricter than `/warn`, deliberately — and drop it once they have left, when there are no
roles to compare and the record still needs tidying. Warning somebody from the dashboard is a search
(`GET /members/search`, registered before `/:userId` so "search" is never read as a member id): a name searches,
and a pasted ID or `<@mention>` (`idFromQuery`) fetches that one member. **Prefix commands take IDs the same
way:** `PrefixOptions.prepare()` fetches anybody given by ID or mention that the cache does not hold before the
command runs, because `getUser` is synchronous and would otherwise miss everybody who has left or not spoken since
start-up — `t?ban <id>` needs to reach exactly those people.
