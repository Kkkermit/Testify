# A blacklisted account may only see why, sign out and delete its data

The dashboard keeps exactly what Discord keeps for a blocked account, and the server is what enforces it.
`refuseBlacklisted` in `src/api/middleware/blacklist.ts` runs after the session loads on every `/api/*` request and
answers 403 `blacklisted` unless the path is one `openToTheBlacklisted` matches whole: the public routes, which
anybody signed out can read anyway, `GET /auth/me`, and `POST /auth/logout`, `/auth/logout-all` and `/auth/erase`.
Three things about it are load-bearing:

- **It is one middleware with an allowlist, not a check per route**, so a route added later is closed to a blocked
  account until somebody lists it. `accessWalk.test.ts` asks every route as a blocked account and fails on any
  that does not refuse it, and on any kept route that does; `blacklistGuard.test.ts` pins that each pattern matches
  whole, so `/auth/me` opens nothing beside it. Unmounting the guard, closing erase and dropping an anchor were each
  proved to go red.
- **`/auth/me` says why.** It carries `blacklist` — the reason, since when and the owners to ask — and an empty
  server list, so Discord is not asked for servers the account could not open. `RequireAuth` then draws
  `BlockedPage` in place of every signed-in screen: the reason, the owners with a link to each one's Discord
  profile, Sign out and Delete my data. It says, as the Discord refusal does, that deleting the data leaves the
  block in place and that asking an owner is the only way to have it lifted. The page is a courtesy; the guard is
  the boundary.
- **A block made mid-session shows on the next click.** `createQueryClient` asks `/auth/me` again whenever any
  query or write is refused as `blacklisted`, so the page turns into `BlockedPage` rather than a screen of errors.
