# Rules that carry over

- **The dashboard owns no logic.** It is a third surface onto the same domain — repositories and
  `*Actions.util.ts` — exactly as commands and buttons are. A validation rule that exists only in a route
  handler is how the two surfaces start disagreeing. `GET /levelling` is literally
  `normaliseSettings(await getLevelSettings())`, so the web inherits the migration off the old `roleId` shape
  rather than reimplementing it.
- **Limits live in `@testify/shared`, not in `src/lib/`.** `LEVEL_LIMITS` moved there and `levelling.util.ts`
  re-exports it, because the browser form and the API have to validate against the same numbers — the web
  accepting a sixth boost role the Discord panel cannot render is exactly the drift this prevents.
- **A list is replaced whole, not patched.** `PUT /boosts` takes the entire array, because the control is a
  multi-select whose value _is_ the list: one request, and no add-then-remove race between two open tabs.
- **A whole-document answer is only trusted while it is the only write in flight.** The settings sections and the
  command toggles each answer with the entire list, and the order those answers arrive in says nothing about the
  order the server applied them — a slow one carries a snapshot taken before a later click and would put that
  click's control back where it was. Every mutation that writes a shared cache key therefore goes through
  `useDocumentMutation`, which declares the key as its `mutationKey` and guards `setQueryData` with
  `client.isMutating({ mutationKey }) === 1`, ending the burst in an `invalidateQueries` so a read decides. A
  mutation is counted as pending across `onMutate`, `onSuccess` and `onSettled` — verified in
  `@tanstack/query-core`'s `mutation.ts`, not assumed. `useDocumentMutation.test.tsx` pins both guards, and each
  was proved to go red without it. A write that shows its change before the answer lands is `useOptimisticMutation`,
  which keys itself the same way: a write started while another was on its way never puts its snapshot back, because
  that snapshot is the other write's optimistic value, and a burst of overlapping writes, whose answers can land in any
  order, or a refusal at its end, is settled by a read.
- **Writes to one address take turns** (`inTurn` in `src/api/middleware/turns.ts`, on every route under
  `/guilds/:guildId`). Most screens read a record, lay the change over it and save it whole, and most lists are counted
  before one is added, so two managers saving at once were both told it worked while one change was lost, and a burst
  passed the limits, posted a panel twice and messaged a kicked member once for each press. The key is the whole path,
  so a slow bulk ban holds up only other bulk bans in that server.
- **A field saved when it is left is left only when focus goes outside it and its own buttons.** `savesOnLeave` goes
  on the element holding the field, its placeholder tokens and its Save and Discard, and holds a press on one of
  those from blurring the field first, which Safari does without focusing the button. Pressing Save once was two
  writes, and Discard saved what it then threw away; a button busy with that save swallowed the press. A button in
  another row takes `holdsFocus` and sends the unsaved value with its own write, as the verification panel's Post
  does. A `MessageEditor` whose `onSave` returns the write puts what was
  typed back when it is refused, since the rollback puts the stored text back in the field.
- **A changed filter shows a skeleton where its results go, never the last filter's results.** A list's query keeps
  its previous answer (`keepPreviousData`) so the filters' own options and the pager stay where they are, and the
  results read `currentData` from `lib/queries.ts`, which is undefined until the answer for the filters as they now
  stand arrives. Showing the kept answer instead looked as if the filter had done nothing until the new list
  replaced it. `MembersDirectory.test.tsx` holds an answer back and fails on the last filter's rows.
- **A refused write is drawn by `Refusal`**, which shows the server's own wording when it gave one and the fallback
  otherwise; `refusalText` is the same rule for a place that needs the string. It goes beside the row whose action
  caused it, matched on `mutation.variables`, never at the foot of the page or beside every row.
- **A draft that edits a saved value is `useDraft(saved)`**, never `useState` copied from the answer in a
  `useEffect`, which overwrote what was being typed whenever another setting on the page saved and the page refetched.
  A new saved value replaces the edit, unless the page saves only what changed and passes `useDraft` a `carry`.
- **A screen with anything to type gives way to `ErrorState` on `isLoadingError`, never `isError`**, which is also true
  when a re-read fails: a laptop waking before its network took the form, and what was typed in it, off the screen.
- **A control that is typed into does not write the URL per keystroke.** `?q=` is written with `replace: true`,
  or Back walks the user back through every character, and the request behind it is debounced (`useDebounced`) so
  a five-character search is one query rather than five. Confirmed in a real browser, not in jsdom.
- **Every mutation writes an audit record, after the change succeeds.** If the audit write itself fails it is
  logged and the request still succeeds — the change did happen, and failing over the bookkeeping is worse.
- **The API starts after `client.login()`** and closes in `src/core/shutdown.ts`. Both matter: before login the
  cache is empty, and a listener left open holds the port against a restart.
- **Every route runs behind an error boundary**, so a throw becomes a 500 with a code rather than a request that
  never answers. A busy port retries before it gives up, and giving up costs the dashboard rather than the bot.
- **Discord failing is not the bot failing.** `/me` asks Discord for the person's guild list, an endpoint Discord
  limits tightly, so right after start-up and a fresh sign-in it can answer 429. `authed` in `src/api/discord.ts`
  waits out a `Retry-After` of up to `MAX_RETRY_WAIT_MS` once; `GuildListCache` reuses a list for 30 seconds and
  stands in with one up to 15 minutes old while Discord refuses; and whatever still fails is an `UpstreamProblem`,
  logged as one `warn` line naming Discord's status rather than as an `[API_ERROR]` with a stack. An `ApiProblem` a
  route throws is a refusal it chose, so it is logged at `debug` whatever its status.
- **No `GET` may mutate anything.** CSRF protection exempts them.
- **`/eval` is never exposed.** It turns a stolen session cookie into a remote shell.
- **`DISCORD_CLIENT_SECRET` never reaches a browser.** The API holds it and nothing else does.
- **Every free-text field goes through `plainText` / `plainLine` in `@testify/shared`.** Not an HTML sanitiser —
  nothing renders these as HTML, and stripping tags would break the `<@123>` and `<#456>` Discord itself needs.
  What it strips is what a markup sanitiser would miss: control characters, and the bidi overrides and
  zero-width characters that make a stored string read as something other than what was typed. The joiners inside a
  joined emoji and between Arabic or Devanagari letters stay, since those are what was typed. The length bound
  runs **after** the strip, so a value padded to the minimum with zero-width spaces is refused rather than
  stored short.
