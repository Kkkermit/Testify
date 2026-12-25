# Adding an interactive panel

This is the dominant UI pattern in the repo. Every panel is **two pieces**:

**1. A pure renderer in `src/lib/<domain>/<name>Panel.util.ts` or `<name>Screen.util.ts`** — state in, message out. No
database calls, no interaction object. This is what makes it unit-testable.

**2. A handler in `src/buttons/<name>.ts`** — `defineButton({ id, ownerOnly, run })`.

Both call the same renderer, so the first render and every re-render cannot drift. Examples to copy:
`shopScreen.util.ts` + `buttons/shop.ts`, `auditPanel.util.ts` + `buttons/auditLog.ts`,
`balancePanel.util.ts` + `buttons/balance.ts`, `inventoryScreen.util.ts` + `buttons/inventory.ts`.

A handler shows the next state with `redrawPanel` from `@lib/discord`, which edits the panel in place and answers
privately instead when its form was opened from somewhere the panel cannot be edited.

A settings panel is drawn by `settingsScreen()` from `@lib/settings`, so all of them have one shape, and its parts come
from beside it: `switchAction(enabled, ready)` is the on and off button, `channelPicker` a channel menu under its
caption, `postingStatus` the line saying it is on, off, or has nowhere to post, and `cannotPostRows` the warning for a
channel the bot has lost. A feature that posts in one channel saves what `nextPlace` answers, which turns it off when
its channel is cleared and refuses one it cannot post in.

## Custom IDs

`customId(id, action, ...args)` builds `id:action:arg1:arg2`. `parseCustomId` splits it back. `id` selects the
handler and must be unique bot-wide; `action` and `args` arrive in the handler's `context`.

`customId()` **throws** if a part contains `:` or the result exceeds Discord's 100 characters — deliberately, so
you find out while writing rather than when Discord rejects the whole message.

## Two absolute rules about state

- **Never store per-interaction state on the client or in a module-level variable.** The original had
  `client.helpData` — global, single-slot, shared across every guild and user, so two people using `/help` at
  once corrupted each other's session.
- **Either encode the state in the custom ID, or re-read it from the database.** Encode small things (page
  number, selected id, section, tab). Re-read anything that will not fit — and re-read the stored config
  regardless before a write, so two admins with the panel open cannot overwrite each other.

  **Prefer saving each press to carrying a draft.** The audit panel once packed 18 ticked events into its custom ID so
  a Save button could write them all, which also wrote back every channel the other admin had just changed. It now
  names one group or event in the custom ID and changes that alone, in one update (`changeAuditLog`). A menu whose
  ticks are saved whole has the same fault, so save what differs from `interaction.component.options`.

## `ownerOnly`

Set `ownerOnly: true` on the handler and **put the invoking user's ID last** in every custom ID it builds. The
router compares the last argument, and refuses everybody a custom ID with nothing after its action. This is a convention the router depends on; test it
(`expect(parseCustomId(id).args.at(-1)).toBe(OWNER)`).

`ownerOnly` says who opened the panel, not what they may still do. A panel outlives the permission it was opened
with, so a settings panel asks its command's permission again on every press (`requireManageServer`), as every one in
`src/buttons/` does; the audit logging panel once did not, and a demoted moderator could switch the log
off. Manage Roles is asked of `interaction.member.permissions` instead, because in `memberPermissions` it can be one
channel's Manage Permissions.

## Re-read before you write

Every handler branch that changes data must re-read the record rather than trusting what the message was
rendered with. A balance shown 30 seconds ago may already be spent.

## Never offer someone else's data as actionable

If a panel can display another user (`/balance @someone`, `/inventory @someone`), render it **read-only**. A Use
or Buy button beside their items that spends _your_ balance is a real bug — it happened, and there are tests
pinning it now.
