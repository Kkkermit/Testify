# The security layer

Built before the first screen, deliberately: retrofitting a guard into fifteen routes is much harder than
writing it once. Every piece has a test proven able to fail.

| Where                         | What it does                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `middleware/security.ts`      | CSP, `frame-ancestors 'none'`, `nosniff`, `no-referrer`, `no-store`, HSTS                  |
| `middleware/csrf.ts`          | Double-submit on every mutating verb, compared with `timingSafeEqual`                      |
| `middleware/host.ts`          | A public name other than `DASHBOARD_BASE_URL`'s is refused, so DNS rebinding reads nothing |
| `middleware/rateLimit.ts`     | Fixed window per session, falling back to address. Bounded, so it cannot leak              |
| `middleware/scanners.ts`      | A guess at `/.env`, a backup or WordPress is a 404 at once, and over ten close `/api`      |
| `middleware/reach.ts`         | The command's own permission, and every channel and role kept within reach                 |
| `middleware/blacklist.ts`     | A blacklisted session reaches only who it is, signing out and Delete my data               |
| `validate.ts`                 | `parseParams` / `parseQuery` / `parseBody`, all zod, all 400 with field issues             |
| `cookies.ts`                  | The only place a cookie is set, so none can be written without its flags                   |
| `errors.ts`                   | `ApiProblem` — a status and a stable `code`, never a stack                                 |
| `lib/infra/secretBox.util.ts` | AES-256-GCM over the OAuth tokens, keyed by HKDF from the session secret                   |

Rules that are easy to break and silent when broken:

- **Nothing reads `c.req.param()` or a raw body.** Everything goes through `validate.ts`, so an unvalidated
  snowflake can never reach a Mongo filter and a page number can never become a negative skip.
- **`script-src` has no `'unsafe-inline'` and no `'unsafe-eval'`.** That single directive is what makes an
  injected `<script>` or `onerror=` inert. A lint rule bans `dangerouslySetInnerHTML`, `innerHTML`, `eval()`
  and `new Function()` so the CSP is the last line rather than the only one.
- **`returnTo` rejects `//evil.example`.** A protocol-relative URL is an absolute one to a browser, so a check
  that only looks for a leading `/` is an open redirect. Backslashes go too — browsers normalise them. The
  **path and the query are checked separately**, because `RequireAuth` carries `pathname + search` through the
  sign-in and a single pattern that refused `?` made signing in impossible from every tabbed page. A `//` inside
  a query _value_ is data — the browser still resolves the path to this origin — and the one place a value
  becomes a redirect target is `returnTo` itself, which is parsed by the same schema on the way through. The query
  allows `*`, which `URLSearchParams` never encodes, and the sign-in page checks the address with the same schema
  and falls back to `/guilds`, because a character typed raw into the address bar ended the sign-in on a 400.
- **`Secure` on cookies is conditional on `NODE_ENV`.** Setting it unconditionally breaks every
  `http://localhost` install, which is the most common self-hosting trip-up there is. Outside development each
  cookie's name also starts `__Host-` (`cookieName`), which a browser takes only from this host, with no Domain, so a
  site on a subdomain cannot plant a session or a CSRF token. The server reads only the name its environment sets, and
  the page echoes the prefixed CSRF cookie before a plain one.
- **A request is answered only under a name the bot can vouch for** (`servesHost`): `DASHBOARD_BASE_URL`'s, an
  address, a one-word name such as a Docker service, or a private suffix like `.local`. A site that points its own
  domain at the bot's address reaches it through a visitor's browser under that domain, which is DNS rebinding, so any
  other public name answers 421 `unknown_host`, the first 20 named once in the log. `/api/health` is exempt, because a
  host's own check asks by whatever name reaches the port, and with no base URL nothing is refused. A browser asking
  for a page gets `wrongAddressPage`, which names the configured address and never the requested one, so the refusal
  cannot be made to say anything. Those 20 names are kept in memory with their counts (`addressWatch.util.ts`) for the
  Runtime tab: they are names the operator's own visitors typed, and a host that moved to a custom domain without
  changing `DASHBOARD_BASE_URL` sees it there instead of in a support ticket.
- **`DASHBOARD_BIND` defaults to `127.0.0.1` and `DASHBOARD_TRUST_PROXY` to false.** Binding everywhere puts an
  admin panel on the internet; trusting `x-forwarded-for` with no proxy in front lets anyone forge their
  rate-limit bucket.
- **Rotating `DASHBOARD_SESSION_SECRET` signs everybody out**, because the sealed tokens no longer open. That
  is the intended behaviour after a leak, and `npm run secret -- --write` is the whole procedure.
- **What was turned away is told once a day** (`RefusalTally`), as `[API_REFUSED]` with a count for each code a 401,
  403 or 429 answered with, and `sign_in_state` or `sign_in_failed` for a sign-in that did not finish. A day, because
  scanners never leave a public address alone and an hourly line was most of a quiet log; within the hour once one has
  been blocked, and at shutdown, so a deploy does not lose the count. `spanMs` says how long the counts cover. Each
  refusal is its own line only at `debug`, and no address is written down. Discord or GitHub failing is a warning that
  `ErrorThrottle` bounds and a count in the same line, since every open page goes on asking. Many `sign_in_state`
  usually means the site is opened at another address than `DASHBOARD_BASE_URL`. A bug (`[API_ERROR]`) is always logged
  in full.
- **A scanner is blocked for what it asks for, not how fast** (`refuseScanners`), since one never reaches the general
  limit. `isProbe` knows what this site never has: dotfiles other than `/.well-known/`, `.sql`, `.bak`, `.php` and the
  like, and WordPress. Each is a 404 before the session or the database is asked, and an address that asks for more than
  ten in fifteen minutes gets 429 for `/api` until they end. A new address on the site that looks like one belongs in
  the test's list of real ones, since it would answer 404.
- **A block costs nobody who is not scanning anything.** The website and `/api/health` stay open to a blocked address,
  so posting bad links cannot hide the site from a crawler, a link preview or an uptime monitor. A request with
  `Sec-Fetch-Site`, which current browsers send over HTTPS and most scanning tools leave out, is neither counted nor
  refused, so the dashboard works beside a scanner on one office, phone or VPN address; one that forges it still gets
  its 404s and the general limit. Only the single public address a trusted proxy names is ever blocked, never the
  socket's, not behind a CDN that sends `CDN-Loop`, and not on a site whose `DASHBOARD_BASE_URL` is plain HTTP. A guess
  whose address could not be told is counted as `scanner_unplaced`, which is how a host learns that nothing is blocked.
- **`visitorHeader` is the one place that says which header names a visitor**, for every limiter and the block. On
  Railway, known by the `RAILWAY_PROJECT_ID` it sets, that is `X-Real-IP`: 2.10.7 read the last forwarded address there
  and never blocked a scan.
- **The same line says what scanners looked for** (`lookedFor`), never whose address: the privacy notice says
  addresses are not stored, and that one is held only as long as its limit, which is why `RateLimiter` sweeps.
- **The app's pages and scripts are counted apart from the API**, 300 a minute each. They shared one count, so seven
  full loads of a screen within fifteen seconds spent it, and every page address then showed the limit as raw JSON.
- **A session is stored as a digest of its cookie** (`storedSessionId`, SHA-256 in hex), and `findSession` takes the
  cookie and hashes it. The cookie was once the document's `_id`, so anybody holding a copy of the database could
  sign in as anybody, an owner included; every other session function takes the stored id a found session carries.
- **A sign-in ends when it has been idle for `DASHBOARD_SESSION_TTL_DAYS`**, so `loadSession` moves the document's end
  and both cookies' on together. The cookies once kept the end set at sign-in, and signed out somebody who used the
  dashboard every day. It is done at most every five minutes, since each time is a write.
- **A sign-in's callback clears only its own pending flow** (`clearOauthCookie`). Any site can send a browser to a
  callback that fails, so clearing every auth cookie there signed people out on somebody else's say-so; a callback
  that succeeds deletes the session the browser held before it, so a copy of the old cookie signs nobody in.
- **A session names its person by their unique username, never the display name** (`fetchUser`). The name goes into
  every audit record, case and ban message the dashboard writes, as the commands' `user.username` does, and a display
  name is free text, so a manager could otherwise sign their changes with another manager's name.
- **Discord turning the bot away is a 403, not a 500** (`asProblem`). `Missing Access` and `Missing Permissions`
  from any route become `bot_missing_permission`, logged as a refusal, never with Discord's path or wording: the
  server's roles are what is wrong, and a 500 told its managers the bot was broken. A route that can check first still
  does (`requireBotPermission`), so nobody is told something happened halfway. Something Discord says is gone is a 404,
  and a 5xx from Discord, or a connection to it that fails, is a 502 logged as its outage.
