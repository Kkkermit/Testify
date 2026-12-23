# Getting around, and not losing work

Five pieces make the common journeys shorter, and four things in them are load-bearing:

- **The server switcher keeps the screen and only the tab.** The server group's heading in the sidebar is a
  disclosure listing every other server the bot is in, each linking to `switchedPath` — the same screen, with
  `?tab=` kept and everything else dropped, because a search or a member id belongs to the server it was typed in.
- **Quick search is built from the sidebar, not beside it.** `searchEntries` reads `navigationFor`, the servers
  in `/auth/me` and the command catalogue, and a command with a screen goes to it through `configurableAt`, named
  as the sidebar names that screen — so a new screen is searchable with no edit. Ctrl+K or ⌘K opens it from
  anywhere; the sidebar and the phone header each have a button too, because a shortcut alone is undiscoverable
  and a phone has no keyboard. A command with no screen opens `/commands?q=`, which the Commands page now keeps
  in the address with `replace`.
- **The setup checklist's defaults are the server's, and it never guesses.** `GET /guilds/:id/setup` says, before
  anything is pressed, exactly where each start would post; `POST /setup/:step` does that and nothing else.
  `setupChecklist.util.ts` only picks a channel its person could post in themselves, **never reuses a log
  channel `@everyone` can read** (a log carries deleted messages), makes a private `#audit-log` only when both the
  bot and the person hold Manage Channels, and refuses a step already done, so a stale page cannot overwrite a
  choice somebody made. Hiding it is per browser, because it is advice rather than state.
- **A delete waits in `UndoProvider`, and nothing is sent until the window closes.** The provider sits above the
  `Outlet`, so the countdown survives moving to another screen; moving the pointer over the notice or focusing it
  holds the clock (WCAG 2.2.1), a keyboard delete hands focus to Undo, and closing the tab sends it at once — DELETEs go out with
  `keepalive`, the one kind of request that outlives the page. A waiting delete still holds its channel and its
  place against the limit, so nothing can be added into the gap and then deleted with it. `schedule` takes an
  optional `refusal(error)`, so a page words its own refusal; AutoMod's rule removal goes through it. `LeaveGuard` is the
  other half: a screen that holds a draft until Save asks before a navigation to another path (`useBlocker`) and
  before a reload or a closed tab (`beforeunload`); a tab on the same screen is not leaving it. A typed field is unsaved
  by `textChanged`, not `!==`, or a space the API trims would have it ask again after every save.
