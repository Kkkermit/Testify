# Responsiveness, and the label trap

Three widths: a drawer below `md`, an icon-only rail from `md`, the full sidebar from `lg`.

**A tab strip wider than the screen has to say so, and has to show where you are.** The owner console's nine
tabs are twice the width of a phone, and the strip did neither: it cut mid-word with nothing indicating the
five tabs past the edge, and landing on `?tab=control` showed the strip at its start with no tab marked at all.
`TabBar` now fades whichever end still has content (`edgesOf`, measured on scroll and on resize) and scrolls the
active tab into view with `inline: "nearest"`, which cannot move the page itself. Both are verified in a real
browser at 390px: landing on Control leaves the strip at `scrollLeft: 510` with the left end faded.
A fade is not a way there, though: the scrollbar is hidden, so with a mouse the tabs past the edge could not be
reached at all, and on a laptop that was the owner console's Control tab. Each end with tabs past it now shows a
chevron, the same ghost icon `Button` the console's other small controls are, over the strip's last 2rem, which the
mask leaves clear; it scrolls by three quarters of the strip, instantly under reduced motion. A vertical mouse wheel
over the strip scrolls it sideways, and lets the page scroll once the strip is at its end. The buttons are out of the
tab order, since the arrow keys already reach every tab.

**A name from Discord wraps inside its box, never widens the page.** A server, channel or role may be named with 100
characters and a person with 32, none of them spaces, and a flex or grid item is never narrower than its longest word
unless told so: the body's `overflow-wrap: break-word` wraps a paragraph, not a flex item. So the element holding a name
in a flex row takes `min-w-0 wrap-anywhere`, and its flex parent `min-w-0` when that is itself an item; `Badge`,
`SectionHeading`, `Toggle`, `Warning` and `SegmentedControl` already do. Measured at 320px, nineteen screens scrolled
sideways with such names, among them the owner console's filter chips. `sweep.mjs --longest` answers every read with
names at those limits and is what finds them; jsdom computes no layout, so no unit test can.

**The drawer scrolls itself and holds the page still.** It is `overflow-y-auto` with `overscroll-contain`, and
`MobileNav` sets `overflow: hidden` on the body while it is open: without both, a phone shorter than the drawer
scrolled the page behind it, and Sign out was out of reach. The account block is pinned to the foot only on the
desktop rail — in the drawer it follows the sections, or a tall phone opens a band of nothing above it. Measured
in a real browser at 390×640 and 520×1100, and pinned by `AppShell.test.tsx`. The hosting partner is
the last row, under Sign out, and scrolls with the rest: pinned to the bottom, it was cut off on iPhones. The icon-only
rail, which has no room for the badge, shows it as an icon row with the badge's words in its tooltip. Turning a large phone on its side closes the drawer, since the rail takes over and the page would otherwise
stay `inert` with nothing open.

**Anything over the whole screen is a `ScreenLayer`, never `fixed inset-0` or `fixed bottom-*`.** Opened from an iPhone's
Home Screen, a page can be laid out a status bar taller than what shows, in every browser on the phone, and `dvh` is wrong
with it. The menu then loses its bottom at the top of the page and its top once the page is scrolled. `ScreenLayer` takes
its place and height from `visualViewport`; no desktop browser shows the fault, so a test looks for the classes.

**iOS blurs the top of a page opened from the Home Screen, unless the page gives it a colour.** From iOS 26 the blur
covers the status bar and the top of the header under it. WebKit drops it when something fixed or sticky is at the top
centre, at least nine tenths of the screen wide, over 10px tall and with a background colour, and fills the status bar
with that colour; it reads neither `theme-color` nor the manifest. `.status-bar-edge` is that element. It draws nothing,
is in `index.html` so it is there before any script, and `MobileNav` has a second in the header's colour. Nothing fixed
and narrow may sit over the top centre above it, and `apple-mobile-web-app-status-bar-style` must not be
`black-translucent`, which brings the blur back.

**At the icon-only width the labels are `sr-only`, never `hidden`.** `hidden` is `display: none`, which removes
them from the accessibility tree and leaves every navigation link named nothing — the exact bug this pattern
exists to avoid. jsdom loads no stylesheet, so a unit test cannot tell the two apart by computing a name; the
unit test pins the class and a real browser check confirms the accessible name survives.

**Every guild-scoped screen names its server, in `PageHeader`'s `server`.** Below `md` the sidebar is a drawer,
so with it closed nothing else on the page says which server is being configured — and "turn levelling off" is a
different decision in each of them. The name sits above the title as a breadcrumb linking to the server's overview.
The overview is the one exception: its `<h1>` _is_ the name, so a breadcrumb there would say it twice. `src/test/pageHeader.test.ts` reads the guild-scoped routes out of `routes.tsx` and
names any screen that stopped passing it, because the prop existed unused on all twelve for as long as it
existed. `useGuildOverview` takes `null` for the screens that serve both a server and the whole bot
(`/commands` is both), so neither has to invent an id to satisfy the hook.

**A server's sidebar names its screens, never its channels.** Overview, Inbox, This week, Channels, Members, Roles,
Settings and Back up and copy come first, then
six collapsible sections, each holding only the screens it names: **Community** (welcome, birthdays, levelling, role
menus, the idea board, the starboard, join to create), **Messages** (announcements, scheduled messages, sticky
messages, auto-responders), **Moderation** (AutoMod, raid protection, the honeypot, warnings, cases, bans, appeals, mod mail, channel
tools, tickets, the audit log, changes), **Stats** (insights, invites, member count, bot statistics), **Economy** (economy settings, treasure,
the lottery, the casino) and **Entertainment** (music, giveaways). There is no catch-all section: a feature is found under what it is
for, and `navigation.test.ts` pins each section's screens so moving one is a decision rather than a drift.
`NavGroup.sections` holds the sections and `SidebarSection` renders one. The sidebar once listed the server's channels,
with a count beside each and features dragged onto them, and both were taken out after review: a real server's
channels turned the sidebar into a scroll, and dragging was the hardest of three ways to choose a channel. Do not put
either back. Six things about it are load-bearing:

- **Channels is one page, `/guilds/:id/channels`.** It lists the channels the bot works in, in Discord's order
  (`channelTree` in `features/channels/channelMap.utils.ts`), each opening that channel's page, then the features
  that work across the whole server. `channelTree` leaves out every channel whose name is `null`, which is how
  `/channels` marks one its reader cannot see, so the page names nothing Discord would not. The entry is
  `exact: false`, so it stays marked on a channel's own page.
- **A feature's channel is chosen on the feature's own page, and nowhere else.** There is no dragging, no Place in
  and no Move to; the page already has the picker, and one way to do a thing is the one people find.
- **A highlight in the sidebar is the surface colour, not `muted`.** The sidebar is already `--color-sidebar`, which is
  the muted grey in the light theme, so a `bg-muted` selection there was invisible.
- **Collapsing only exists where labels do.** At the icon-only rail there is nothing to read and no room for a
  toggle, so the button is `hidden lg:flex` and the items stay flat there whatever the state says. A collapsed
  section at that width would hide the icons and leave nothing to click. The button being `display: none` is
  what keeps `aria-expanded="false"` from contradicting a list the rail is still showing.
- **The section holding the current page opens itself** (`sectionHolds`), so a collapsed section can never hide
  where you are, and it re-opens when a navigation lands inside it.
- **`allNavItems` reaches into sections.** It is what quick search, the help page and the tests read; a screen
  reachable only from a section would otherwise look like it had left the navigation entirely.

`navigation.test.ts` pins the **sorted** set of every server screen's path rather than their order, because which
section a screen sits in is a grouping choice and reachability is the rule. Quick search adds the server's channels
from the same `channelTree`, so a channel found there opens the page the Channels list would.
