# Adding to the dashboard

Three registries exist so the common changes are data rather than edits to a screen. Reach for these first — a
new `if` in the shell is nearly always the wrong answer.

| To add…              | Edit                                    | And nothing else changes                                |
| -------------------- | --------------------------------------- | ------------------------------------------------------- |
| a sidebar section    | `config/navigation.ts`                  | icon rail, tooltips, active marker, mobile drawer       |
| a bot feature's look | `config/features.ts`                    | the overview grid, and anywhere else a feature is shown |
| a levelling tab      | `features/levelling/levelling.types.ts` | the tab bar, its icon, and `?tab=` in the URL           |

`featureLook` falls back to a neutral icon for a key it has never seen, so the API can ship a feature before the
dashboard knows about it and the grid renders a row rather than a hole. There is a test pinning that.

**A whole settings screen is six edits, in this order.** Audit logging is the most recent worked example — copy
it rather than starting from a page.

1. `shared/src/<name>.ts` — the limits, the response shape and the zod schema, exported from `shared/src/index.ts`.
   Anything the bot already knows (an event list, a label map, a shorthand like audit logging's `all`) **moves**
   here and is re-exported from `src/lib/`, rather than being copied.
2. `src/api/routes/<name>.ts` — read and write through the repository, `auditChange` after the write succeeds.
3. `src/api/routes/guilds.ts` — one `guilds.route("/:guildId/<name>", …)` line, so it inherits `requireGuild`.
4. `dashboard/src/features/<name>/` — `use<Name>.ts`, `<name>.utils.ts` for the rules, then the page.
5. `dashboard/src/routes.tsx` and `config/navigation.ts` — one lazy import and one nav entry.
6. `src/lib/settings/featureStatus.util.ts`, `config/features.ts` and `features/commands/commands.utils.ts` — one
   entry in `FEATURE_SOURCES` says what the overview shows for it, the tile links to it, and the command it
   replaces stops counting as Discord-only. If a host can switch the feature off, its route and screen go under it in
   `shared/src/botFeatures.ts` too.

Step 3 is the one that fails silently: an unmounted sub-app falls through to the SPA catch-all and lands the
browser back on the guild picker. A request cannot tell that apart from a refusal, because `requireGuild`
answers first — so `tests/api/server.test.ts` reads Hono's route table instead.

**Two write shapes, the same split as the Discord panels ([project structure](../structure.md#the-panel-renderers-in-srclib)).** Levelling and
welcome write on every control and re-read before each one, because each control is an independent decision.
Audit logging holds a whole draft and writes once, because channels and a set of events are one decision and
half of it applied is not a state anyone wants. Pick by that test, not by which is less code. A draft is sent as what
changed in it (`auditLogPatchOf`), never whole, so a channel deleted since does not refuse the rest.

**Native controls are restyled once, in `index.css`'s base layer, never per call site.** The scrollbars
(`scrollbar-width` for Firefox _and_ `::-webkit-scrollbar` for WebKit — both, or a dark page gets a bright strip
down the side of every list), the checkbox and radio metrics, and the select's chevron all live there. Two
consequences worth knowing: a Tailwind utility beats a base-layer rule, so the room for the chevron is the
`SELECT` class rather than the base `padding-right`; and `scrollbar-none` is a utility for a scroller whose bar
would draw over the thing it scrolls — the tab underline is the case it exists for.

**The design skills in `.claude/skills` lead the visual direction.** They are vendored rather than installed so
they load in every session, including the remote ones. `docs/dashboard/guide.md` §19 records the palette, type
scale and spacing as they stand today, and is a baseline to rewrite against rather than a contract to defend —
where a skill disagrees with it, the skill wins and §19 is updated. What does **not** move: tokens stay the
single source, the accessibility floor only rises, and the CSP is untouchable.

**No component writes a colour, a radius or a duration.** They come from `@theme` in `index.css` — including the
`--color-hue-*` colours and the radius scale — which is what makes a fork's rebrand one file. A hex value in a
`.tsx` is a review comment.

**Nothing moves on load, and a colour names a part of the bot rather than decorating it.** A page arrives whole;
motion is kept for a change somebody caused — a dialog, a tab, a warning — and for a skeleton's sheen. Each feature
and command category wears one of the six `--color-hue-*` colours **on its icon only**, over the neutral `bg-muted`
tile, grouped as the sidebar groups the bot: green community, blue messages, stats and information, red moderation and
support, amber money, pink entertainment, violet games, grey the bot's own settings. `features.test.ts` fails if the
categories collapse into fewer hues or reach for one `contrast.test.ts` does not measure. Stat tiles colour their icon
the same way, and the owner console's usage panels each draw their bars in a hue at a fifth of its strength. A wash
behind the icon is what made a page of twenty tiles loud, and it stays gone. A figure is the page's face with
`tabular-nums`; mono is for what is typed literally. A label is sentence case, never letterspaced capitals. The guide's
§19.3, §19.4 and §19.8 hold the detail.

**The radius scale is four tokens and nothing else**: `--radius-chip` (6px) for inline chips, bars and the
segmented control's buttons, `--radius-field` (8px) for inputs, list shells and rows, `--radius-card` (10px) for
cards and panels, `--radius-tile` (16px) for the brand tile. `rounded-full` stays, because a pill is a shape
rather than a size. Seventeen call sites reached for Tailwind's own `rounded`, `rounded-sm`, `rounded-md`,
`rounded-lg` and `rounded-2xl` — 4px, 2px, 6px, 8px and 16px, so the page carried five corner sizes nobody
chose, two of them barely rounded at all. `src/test/radius.test.ts` sweeps `.ts` **and** `.tsx`, because
`fieldStyles.ts` is a class string on every input in the app and a `.tsx`-only sweep missed it.

**Nor does one write its own padding.** `Card` takes `padding="none" | "compact" | "default"`, and all three use
the same 24px inline padding so every card's content starts on the same column whatever its density — a card
that reaches for `p-4` puts its text 8px left of the rest of the page. Vertical rhythm is one `gap-6` on the
content column in `AppShell`, not a margin per section. Both are pinned by tests, and both were found by
measuring the rendered page rather than by looking at it.

A margin between siblings is nearly always the wrong tool — a flex column with a `gap` is the right one, because
it cannot leave a stray margin behind when a sibling is conditionally absent. **A grid of panels wants
`items-start`** unless the cards should match heights: without it the shorter card stretches, and the
dead space inside its border is the "massive gap" that keeps getting reported. The one legitimate margin is
inside a CSS `columns` layout, where `gap` does not apply between items at all (`AreaPicker`'s `mb-6`).

**A two-column layout needs enough cards, of similar enough size, or it leaves holes.** Both mechanisms fail
the same way and neither can be reasoned around:

- **A `columns` balancer can only give a column a _prefix_ of the DOM order**, so with one card much taller than
  the rest, source order decides how big the void is. It is the right tool with several panels of roughly one size,
  such as the access screen's areas, and the wrong one with two. The audit log's groups left it for one row each once
  a group had a channel to choose and could open.
- **A `grid` with an odd number of cards orphans the last one**, leaving half a row empty under it. Give it
  `col-span-2` when it is the odd one out, as the usage tab's screens panel is.
- **A grid item defaults to `min-width: auto`, so the widest card sets the whole track.** One guild card in the
  picker carried a `shrink-0` "No permission" badge, and its min-content pinned the page at 391px: at a 320px
  viewport every other card shrank and that one did not, so a phone got a horizontal scrollbar on the first
  screen after signing in. `[&>li]:min-w-0` on the `<ul>` is the fix, and `FeatureGrid` already had it.
  Measured in a real browser at 320px and 390px across all seventeen routes, because nothing in jsdom can see
  a layout.
- **A name with no spaces wraps rather than pushing the page sideways.** `body` has `overflow-wrap: break-word`,
  which wraps a long word without changing how anything is sized, so a flex item holding a name still needs
  `min-w-0` with `wrap-anywhere` or `truncate`. A 32-character bot name, which Discord allows, pushed the phone
  header's menu and account buttons off every page until `MobileNav`, `PageHeader` and the site header had both.

**The settings page is the worked example of getting this wrong.** Seven cards over four groups meant a group
with one card left half the page blank, and a short card beside a tall one left a 300px void — reported as
"massive gaps", and correctly. Two columns of cards was the wrong container for it. Every feature page is now
`SettingRows`: full-width panels of hairline-divided rows, each the setting's name in a fixed 18rem column on the
left and its control on the right, under a `Summary` sentence saying what the feature does right now. `Field`,
`Toggle`, `CheckList`, `FieldGroup` and `RowActions` become rows by themselves inside a panel, so no screen lays out a
row by hand. No arrangement of heights can leave a hole, the names all start on one column, and each page reads as the
list of settings it is. Reach for that shape before a masonry whenever the cards are forms rather than tiles; the
guide's §11 has the rules.

**No two modules may differ only by case.** `Field.tsx` beside `field.ts` is two files on Linux and one on
macOS or Windows, so `@/components/form/Field` resolves to the class strings there and the page dies at start-up
with `does not provide an export named 'Field'`. Nothing local catches it — Linux is case-sensitive and so is
CI — so `tests/core/conventions.test.ts` walks `src`, `shared/src` and `dashboard/src` and names the pair. The
class strings are `fieldStyles.ts` for exactly this reason.

**A required picker shows a placeholder, never its first option.** A `<select>` whose value matches no option
displays the first one anyway, so a `ChannelPicker` with `allowNone={false}` and nothing saved looked filled in
while holding `null` — and choosing the channel it showed fired no change, so the ticket form refused what it
displayed until every picker was changed away and back. It now renders a disabled "Choose a channel" for `null`
and names a deleted channel rather than showing another. A form with several required fields names every one
still missing (`ticketMissing`), not only the first, so they can be filled in any order.

**Nor does one format its own dates, numbers or units.** `lib/datetime.ts` holds `shortDate`, `dateAndTime`,
`dayAndMonth`, `calendarDate`, `monthName`, `clockTime`, `numericDateTime`, `since` and `formatUptime`, and `lib/intl.ts` holds `formatNumber`, `formatPercent` and `formatUnit`.
All of them write in the language the reader chose and never in the browser's own region: a bare
`toLocaleString()` renders `7/30/2026` for one admin and `30/07/2026` for another, and the two are unreadable as
each other. English is British (`formattingLocale` maps `en` to `en-GB`), so `30 Jul 2026` cannot be misread, and
every other language gets its own month names, separators and unit symbols — `30. Juli 2026`, `7,2 ko`, `42 мс`.
The month is always a word, which matters most on an audit trail, with one exception: each line
in the owner console's logs is stamped `30/11/2026 14:03:07` (`numericDateTime`), day first in every language. **A stored `YYYY-MM-DD` day goes through
`calendarDate` or `dayAndMonth`, never `shortDate`**: read as a time it is UTC midnight, which every reader west of
UTC sees as the day before — the status page, traffic, insights and the privacy notice's date all did. Formatters are cached per locale, so switching
language never reuses the old one. **No other file builds an `Intl` formatter or calls `toLocaleDateString`**, because
only `formattingLocale` is guaranteed a tag the browser accepts: four screens passed `i18n.language` instead, which is
whatever the browser reported, and Chromium's `en-US@posix` made `Intl.DateTimeFormat` throw and took the birthdays page
down. `src/test/formatters.test.ts` fails on one anywhere else, and was proved to name all four. **i18next's own
`{{count, number}}` is one of these too**: its built-in formatter is built from `i18n.language`, so the same tag left
every count in the dashboard ungrouped — `1234 members` — and wrote `lang="en-US@posix"` onto the page. The language
detector now hands i18next `readableTag` of what the browser said, the `number` format is `formatNumber`, and `lang`
is the resolved locale. `src/i18n/index.test.ts` pins both, and reproduces `1234` without the fix.

**Repeated markup becomes a primitive, not a copy.** Three files with their own segmented control is three
places to fix an `aria-pressed` bug: `SegmentedControl`, `DataList`/`Figure`, `TabBar`, `Card` and the `FIELD` /
`LABEL` / `CHECK_ROW` class strings exist so a control's semantics and its type scale are each written once.
Before writing a local `Row`, `Figure` or picker in a feature directory, check `components/primitives`.

`SwitchTrack` is the worked example of why. `Toggle` and the per-command switch each had their own copy of the
same track and knob, so one wrong colour was two bugs — and the copy had also drifted, rendering a raw
translation key into the description a screen reader reads. Two things about it are load-bearing:

- **It has to stay a sibling of the `<input>` that drives it.** The track colour is a `peer-checked:` rule, and
  a general sibling combinator cannot reach a descendant — which is also why the knob takes the state as a prop
  rather than a `peer-checked:` class of its own. Wrapping the track in a positioning `<span>` silently stops it
  ever turning on; it takes a `className` instead.
- **Neither half of the knob may be `foreground`.** That token inverts with the theme, so a knob using it is
  white on the filled track in dark and near-black in light, where it reads as a hole punched through the
  switch. White on the fill, the field-border colour on the card — both already measured by `contrast.test.ts`.
