# The website is on by default, and the dashboard is a part of it

`/`, `/docs` and `/source-code` are a public website for whoever runs a copy of the bot: what it is, how to run it
and change it, and its code. They are routes in the same SPA and the same process as the dashboard, under
`features/site/`, `features/docs/` and `features/source/`, wrapped in `SiteShell` rather than `AppShell`.
`SITE_ENABLED` is on unless it says `false`, and the API starts when either it or `DASHBOARD_ENABLED` is on, on the
same `DASHBOARD_PORT` and `DASHBOARD_BIND` — a second set of names would have been a second place to configure one
listener. Five things about it are load-bearing:

- **With the dashboard off, nothing of it is mounted.** `createApi` always mounts the public routes — health,
  `/api/bot`, `/api/site`, `/api/status` and the help articles — and everything else only under `DASHBOARD_ENABLED`, so a site-only
  install answers 404 to `/api/auth` rather than a half-configured sign-in. `GET /api/site` tells the page which it
  is: the header's dashboard link and the landing page's sign-in disappear, and `/sign-in` explains why. The support
  router is split for the same reason: reading articles is public, asking needs a session.
- **The docs are the repository's own Markdown, bundled at build time.** `docs.pages.ts` names a file, or sections
  of one by heading, per page, and `?raw` imports through the `@repo` alias pull them in as their own chunks — so a
  copy's docs describe the code it runs, and nothing is fetched to read them. `docs.pages.test.ts` fails on a section
  that no longer exists, which is what catches a renamed heading. A link to a file goes to the page showing it whole,
  or to the one source marked `home` when pages show only sections of it, as `/docs/features` is for `features.md`.
  The Dockerfile copies `README.md`, `docs/` and `.env.example` into the build stage for this, and `.dockerignore`
  keeps only the pictures out.
- **Markdown is lexed by marked and drawn as React elements, never as HTML.** A raw HTML token is dropped and its
  entities decoded; `dangerouslySetInnerHTML` stays banned, and a link with any scheme but `http`, `https` or `mailto`
  is drawn as its text (`SAFE_SCHEME`). A link to a file a docs page shows goes to that page, any
  other repository path to the source browser, and a picture becomes its description with a link. Highlighting is
  lowlight's tree turned into spans, with every colour a token `contrast.test.ts` measures. `marked`, `lowlight` and
  `highlight.js` sit in their own `markdown` chunk, so the first load grew by the routes and the English strings,
  about 6 kB gzipped, and not by the renderer.
- **GitHub is read on request, never on a timer.** `GitHubReader` in `src/lib/site/` asks only when a page does,
  keeps each answer an hour, shares a request already on its way and keeps no failure; every call goes through
  `fetchJson`/`fetchRaw` and lands on the status page as GitHub. The code shown is the running release's tag
  (`release/v<version>`, then `v<version>` or the bare version), and the default branch only without one. A file
  is served only if the tree lists it, and a private repository is refused outright, because a host's token could
  otherwise read it out to anybody. Without `SITE_GITHUB_TOKEN` that is GitHub's 60 requests an hour per address,
  and on a shared host other customers spend the same 60, so the page can be refused before it asks once: the 502's
  log line then names the token (`gitHubAdvice`), as it does when GitHub refuses a token that has expired. The token
  is never sent anywhere but `api.github.com`, and `findLeak` treats it as a secret. **Visitors cannot make it ask
  GitHub without end.** The answers are shared and kept an hour, but each file not already held is a fresh download,
  so at most `SITE_LIMITS.freshFilesPerHour` (200, one cache's worth) are fetched an hour for everybody together,
  judged before the cache is touched so a refusal pushes out no file already held; past it a new file answers 503
  `source_busy`, and one address reads at most 60 files a minute (`SOURCE_LIMIT`). A 429, or a 403 outside the traffic
  calls, stops every request to GitHub for `pauseMinutes` (5), so reloads cannot add to a limit GitHub is enforcing,
  and what is asked meanwhile spends none of the hour's files and writes no warning; a 403 from the traffic calls is a
  token without Administration read, and pauses nothing.
- **Traffic needs the token and is kept, the numbers do not.** GitHub holds 14 days of views and clones and wants
  Administration read for them; `githubtraffic` keeps a row per day for `SITE_LIMITS.trafficDaysKept` (365) under a
  TTL, written whenever the page reads them, so the chart reaches past a fortnight. Without a token, or with one
  GitHub refuses, the card says how to add one rather than drawing zeros.

**A link to the website unfurls as the bot.** Discord and every other site that previews a link read the page's HTML and
run none of its script, and the brand test keeps the bot's name out of `index.html`, so `serveDashboard` fills the head
as it sends the page (`readLinkPreview`, `withPreview` in `src/lib/site/linkPreview.util.ts`): the bot's name as the
title, a page's own description or, on a page the build did not write, `strings.site.preview` (the same sentence as
English `landing.description`), its banner across the card or its picture beside the text, as PNG because not every
unfurler reads WebP, and the page's own address under `DASHBOARD_BASE_URL`. Three things about it are load-bearing:
everything written is escaped, since the name is whatever the owner typed; the head is filled through replacer
functions, so a `$&` in a name stays literal; and the page waits at most `PREVIEW_WAIT_MS` for Discord, then goes out
with the name alone, and a preview that throws costs the card and never the page.

**Only the website is indexable.** `security.ts` sends `X-Robots-Tag: noindex` on every path but `/`, the home page in
each other language (`/de`, `/fr` and the rest, from `BOT_LANGUAGES`), `/docs`, a docs page, a help article
(`/docs/guides/<id>`), `/terms`, `/privacy` and the four icons a search result shows beside the site (`indexable`), and
`robots.txt` says the same, which `wellKnown.test.ts` holds it to, along with a home for every language the dashboard's
`LOCALES` lists. `robots.txt` also allows `/assets/`, `/fonts/` and the public API answers those pages are drawn from:
Google runs no script it may not fetch, so without them it judged each page by its text alone and never saw its
layout. The header still keeps every one of them out of results. The screens public pages link to (`/status`,
`/appearance`, `/sign-in`, `/guilds`, `/source-code`) are allowed too, because a crawler refused a page never reads its
`noindex` and can list the bare address. Each home page is also allowed with a query, or a tagged link such as
`/?ref=list` is refused and its credit lost. A docs page is titled `<page> · Discord bot docs · <bot>`
(`docs.titleContext`), since "Quick start · Docs" says nothing of what it is about to somebody reading a result; an
article and the comparison say it themselves, so `titleContext` leaves it off and the title fits. The articles
`discord-bot-code-that-works.md` and `discord-music-bot-not-working.md` name a year and versions, so both are checked
again each December. The source browser is not indexed: a crawler sees an
empty shell titled like the home page there, and a source file is GitHub's to be found by, not this copy's.
`serveDashboard` answers a path with a file extension under `/source-code/` with the page rather than a 404, because
`src/core/loader.ts` is a route there, not an asset. Anywhere else an extension or a segment starting with a dot
(`/.env`, `/.git/config`) that names no built file is a plain 404 without the page, which is what a scanner asks for.
An address the app has no screen for (`APP_PAGES`, read against `routes.tsx` by `static.test.ts`), a `/docs/<slug>`
that names no pre-rendered page, and a help article this copy hides or never had, gets the app, which draws its own
not-found, with a 404 and `noindex`, so a mistyped address is never a page a search engine keeps.

**Every public page is also plain HTML, for a reader that runs no script.** Most AI crawlers and some search engines
never run the app, so they used to see an empty `<div id="root">`. Four things about it are load-bearing:

- **It is written at build time, from the website's own code.** `npm run build` runs `dashboard/scripts/prerender.ts`
  after `vite build`. It loads `features/docs/prerender.ts` through Vite, so the page list, `sourcesOf`, the heading ids
  and `destinationOf` are the ones the website uses; it writes `dist/prerender/pages.json`, `llms.txt`, `llms-full.txt`
  and `docs/<page>.md`. A raw HTML tag in a file is dropped, as the website drops it, and `verify:bundle` fails a build
  without these files. A page's Markdown links to the other pages' Markdown and, for any other file, to GitHub
  (`withMarkdownLinks`), since a path relative to the repository leads nowhere from `/docs/<page>.md`. The server makes
  those links absolute under `DASHBOARD_BASE_URL`, adds the help articles, which the build cannot know, to
  `llms-full.txt` and `/docs/guides.md`, and answers `/docs/<page>` with the Markdown when `Accept` prefers it, as some
  coding assistants ask. The docs navigation carries each page's summary only on `/docs`: on every page it was most of
  what a short help article said. `/terms` and `/privacy` are written from `legal.content.ts` and the English strings
  (`features/legal/prerender.ts`), without the operator's card, which only the running bot knows, and the home pages
  from the landing page's own strings (`features/site/prerender.ts`, below). A link to a heading inside a section a docs
  page shows lands on that page (`pagesByHeading`), not in the source browser; the in-browser docs, which load one
  page's files at a time, still send it there.
- **`serveDashboard` puts a page's HTML inside `#root`**, which React replaces when it mounts. That HTML has no layout of
  its own, so `.prerendered` hides it where scripts run, and shows it after six seconds in case the app never starts. The
  loading screen beside `#root`, `.boot`, covers those six seconds. The HTML comes with the page's own title in the format
  `usePageTitle` gives it, on the link card too, its summary as the description, and a canonical link.
  `filledIn` writes what only the running bot knows, escaped: `{bot}` is its name, so the legal pages describe the copy
  that serves them, `{prefix}` its default prefix, and a link between `<!--invite-->` markers gets the invite once
  Discord has said which application the bot is, and is dropped until then; the docs' own `{bot}` and `{prefix}` open
  with `&#123;` so they are shown, not filled. The home page in every language carries `SoftwareApplication`, `WebSite`
  and `Organization` structured data, the first in that page's language, its `sameAs` the repository and `profiles` from
  `testify.config.json`, which is empty unless a copy names its own listings; every other page carries a
  `BreadcrumbList` of the pages above it. Every block has `<` escaped so no bot name can end it. The build's
  `pages.json` itself answers 404.
- **The help articles are written by the server, not the build**, because which ones exist and what they say
  depends on the copy: its name, prefix, facts and switched-off features. `guideAt` in `src/lib/site/` reads them
  from `supportDesk`, the same desk `/api/support` answers from, and draws each from `articleBlocks`, the blocks the
  website draws, so a link the website would not follow is text here too. Each goes inside the guides page the build
  wrote, which keeps the docs navigation, with the article's own title, its first paragraph as the description and
  its related guides; `/docs/guides` lists every written article by topic (`articlesByTopic`, which the website groups
  by too), and the sitemap names each.
- **Only a public address is ever published.** The canonical link, the structured data's addresses, `/sitemap.xml`
  and the `Sitemap:` line added to `robots.txt` all need `DASHBOARD_BASE_URL`; without it there is no sitemap, rather
  than one full of `localhost`. With an `https` address and `INDEXNOW_KEY`, the bot serves `/<key>.txt` and, once the
  website is listening, posts the pages that changed to IndexNow; a failure is one `[WEBSITE]` warning and nothing
  else, and the call is not recorded on the status page.
- **A page is dated by its words, never by the start.** `sitepages` keeps a hash of each page, without the navigation
  every docs page shares, and the day it last changed, under its full address, so a site that moves announces itself again. `announcePages` compares them once per start, gives the sitemap
  its `<lastmod>` dates, and marks a page announced only once IndexNow has taken it. A date that moved on every deploy
  would teach a search engine to ignore it.

**The bot gzips what it serves of the website itself**, because the first load is over a megabyte unpacked and a proxy in
front compresses nothing unless told to. A script, stylesheet or text file is packed once and held, and the two text files with every help article are filled in
once in ten minutes, gzipped or not: each filling reads every article, and nobody may make the bot do that on demand; a page is packed as
it is sent. API answers are left as they are, since one can mix a secret with something the caller wrote; the help
articles, the command list and the source browser's files hold neither, so those few are packed (`FIXED_ANSWERS`: the
help index is 67 kB, and 17 kB packed). Add to that list only an answer with neither in it. `/index.html`
is sent to `/`: the file itself has no name or preview filled in, and would be cached past its release. Every answer
carries an `ETag`, so a browser or a crawler holding the same page is sent a 304. `robots.txt` and the sitemap are
outside the rate limit, since a crawler refused the first stops reading the site, and `www.` in front of the configured
name is sent on to it with a 301 (`host.ts`).

**The home page has an address in each language**, `/` for English and `/de`, `/es`, `/fr`, `/it`, `/ja`, `/nl` and
`/ru` for the rest (`homePath` in `i18n/languages.ts`), so a search engine can show each reader the version in their
language. Five things about it are load-bearing:

- **Every version is built from the same strings the landing page draws.** `prerenderHomes` walks `FEATURES`,
  `QUESTIONS`, `START_EXAMPLES` and `SELF_HOST_STEPS` with an i18next instance of its own over all eight dictionaries,
  so plurals and placeholders come out as the app writes them, and it imports no React. Each has the hero, the feature
  cards with their commands, the setup steps, the questions, a link to `/docs` and to the repository, and the eight
  languages as links. `prerender.test.ts` holds every version to the same elements in the same order, since the eight
  are equivalents only while they say the same thing. They describe the copy as built, with the dashboard and every
  feature on; the app, once it runs, leaves out what this copy has switched off.
- **The build says what each page is; the server says it in the head.** A home's record in `pages.json` names its
  `lang`, which `withLanguage` puts on `<html lang>`, and its `alternates`, all eight and `x-default` for `/`.
  `withAlternates` writes them as `<link rel="alternate" hreflang>` at absolute addresses, and the sitemap repeats them
  as `xhtml:link` beside each home, both only under `DASHBOARD_BASE_URL`, like the canonical link. A page with no
  `lang` stays English, which every docs page is.
- **A language's home is not a page under the English one.** `isHome` knows the homes as the pages `/` names as its
  versions, and each gets the home page's structured data rather than a `BreadcrumbList` that would file `/fr` under
  `/`. Its title and description are its own language's `landing.pageTitle` and `landing.description`.
- **The address decides the language.** i18next's `address` detector reads a language's home before the stored choice
  and the browser's, and the route gives `LandingPage` its `locale`, which `useLanguageHome` applies on every arrival,
  so Back and Forward between versions change it too. `/` names no language and opens in the reader's own choice, as
  every other page does; a move to it from the language links or the header's select carries the chosen language in
  the history entry's state, so picking English shows English there. On a home page the select goes to the chosen
  language's home rather than changing the language in place (`useGoToLanguageHome`), and the header's name links to
  the home in the language being read. A language reached by its address is kept like a choice.
- **Each version links all eight**, `LanguageLinks` on the page and the same list in the pre-rendered HTML, each a plain
  link named in its own language from `LOCALE_NAMES`, with `hreflang` and `lang`, so a crawler that never runs the app
  still finds every version from any one of them.

**The language is chosen on the site and kept through sign-in.** `LanguageSelect` sits in the site's header and on
`/sign-in`, and writes the same `testify:locale` the Appearance screen does, so somebody who picks German on the landing
page, or arrives at `/de`, signs in to a dashboard already in German. Everything the site draws is translated; the docs'
bodies are the repository's English, and a page read in another language says so (`docs.englishOnly`).

**Status and Appearance are the website's, signed in or not.** Both routes sit under `SiteShell` with its `column`
margins, and the dashboard's sidebar links to them as it links to the docs. Appearance keeps everything in the browser,
so nothing on it needs an account; Status shows its inner half to somebody signed in ([status.md](status.md)), which it
learns from `useReader`, and that never asks `/auth/me` on a host with no dashboard, which would only refuse. The
header links Status by name and Appearance with a palette icon, and the footer links both by name. Below 640px the
header holds only the links and that icon, with the language reached through Appearance: measured at 320px in every
language, the select did not fit beside Spanish, Italian or Russian. A label never wraps, since one that does reads as
two links; the row itself takes a second line in the longest languages under 400px.

**A link followed out of the docs, the source or the dashboard leaves a way back.** `followTrails` in `lib/trail.ts`
subscribes to the router, so the page a link was followed from is recorded before React renders the page it leads to
and `TrailBack` can show "Back to …" on that page's first render; a trail recorded in an effect would arrive one
render late. From the dashboard it is recorded only for a page outside it, so Status or Appearance opened from a
server's screen returns there. Three things about it are load-bearing:

- **The trail belongs to the history entry**, keyed by `location.key` and kept in `sessionStorage`, so Back,
  Forward and a reload all find it again. What is read back must name a docs, source or dashboard page, so nothing
  written into storage by hand becomes a link off the site.
- **The button goes back through history, not forward to the address** (`navigate(-1)`), which is what returns the
  reader to their place on the page — measured in a browser, a link followed from 7,694px down a docs page comes back
  to 7,694px. A modified click is left alone, so it opens the page afresh as any link would.
- **`ScrollRestoration` is mounted only on the site's pages** (`remembersScroll`), by `ScrollMemory` at the router's
  root. It returns a new page to its top on every change of address, and the dashboard's screens keep their filters,
  pages and tabs in the address, so mounted everywhere it would throw a reader to the top of the members list on each
  keystroke. The site's pages never write their own address.

**The landing page types real commands.** `Composer` is Discord's message box typing `/play`, `/remind me` and
`/warn create`, with the menu filled from the generated `docs/commands.md`. `composer.utils.test.ts` reads each
command's own file and fails on a command, option or prefix alias it types that the bot no longer declares. It holds
still on the finished line under reduced motion, stops while the tab is hidden, and says what it typed in words for
a screen reader, since the box itself is `aria-hidden`.

**What the landing page says is checked against the bot.** Each feature card names the commands that do it, from
`FEATURES` in `landing.content.ts`; `composer.utils.test.ts` fails on a name `docs/commands.md` no longer lists, and on
a setup example whose subcommand the command's file no longer declares. `shownFeatures` hides a card whose feature a
host switched off, or whose commands all are, and drops the switched-off names from the rest. The command count is the
badge `docs/commands.md` carries, so it cannot drift from the list it links to. The setup steps and the questions leave
the dashboard out when it is off, and the questions are the short answers: the full ones stay in `/docs/faq`, which
they link to. The sidebar's "Home page" link, beside Docs and Source code, is the way back from the dashboard.
