<div align="center">

# 🔒 Security policy

**How to report a vulnerability, and how Testify handles what it is trusted with.**

[![Report a vulnerability](https://img.shields.io/badge/report-privately-dc2626?style=for-the-badge&logo=github)](https://github.com/Kkkermit/Testify/security/advisories/new)
[![Supported: 2.x](https://img.shields.io/badge/supported-2.x-16a34a?style=for-the-badge)](#️-supported-versions)
[![npm audit: high](https://img.shields.io/badge/npm_audit-high-cb3837?style=for-the-badge&logo=npm&logoColor=white)](#-dependency-scanning)
[![Snyk: nightly](https://img.shields.io/badge/Snyk-nightly-4C4A73?style=for-the-badge&logo=snyk&logoColor=white)](../.github/workflows/nightly.yml)

[Reporting](#-reporting-a-vulnerability) · [Scope](#-scope) · [Data](#️-what-the-bot-does-with-sensitive-data) ·
[Dashboard](#️-the-web-dashboard) · [Self-hosting](#️-self-hosting-checklist) · [Dependencies](#-dependency-scanning)

</div>

---

## 📮 Reporting a vulnerability

> [!CAUTION]
> **Please do not open a public issue for a security problem.** A public report is a public exploit until it is
> fixed.

Report it through GitHub's **[private vulnerability reporting](https://github.com/Kkkermit/Testify/security/advisories/new)**
on this repository, or to the maintainer directly on [Discord](https://discord.gg/xcMVwAVjSD). Include:

1. **What you found** — the component, route or command.
2. **How to reproduce it** — the smallest steps that show it.
3. **What an attacker could do with it** — read, change, escalate, or take down.

You can expect a first response within a few days. Fixes land on `develop` and ship to `main` in the next release —
sooner, in a release of their own, when the problem is serious.

## 🗓️ Supported versions

| Version | Supported | Notes                                       |
| ------- | :-------: | ------------------------------------------- |
| 2.x     |    ✅     | The TypeScript rewrite. Every fix goes here |
| 1.x     |    ❌     | The original JavaScript bot. No longer kept |

## 🎯 Scope

| In scope                                                                   | Out of scope                                                    |
| -------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Anything in this repository: the bot, the dashboard API and the SPA        | Discord itself, MongoDB Atlas, or any other outside service     |
| Reaching another server's data, or acting beyond your Discord permissions  | A self-hoster who exposed their own `.env` or ran as root       |
| Reaching the owner console or `/eval` without being in `DISCORD_OWNER_IDS` | Denial of service by sheer volume against somebody's own host   |
| Leaking a token, secret, session or anybody's personal data                | Social engineering of maintainers or users                      |
| A dependency advisory that is actually reachable from the running code     | An advisory reachable only from build tooling, already excepted |

## 🗝️ What the bot does with sensitive data

| What                   | How it is handled                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bot credentials**    | Read once from the environment by `src/config/env.ts`, validated, and never written to the database or the logs. `/eval` output redacts every environment value whose name looks like a secret.                                                                                                                                                     |
| **Dashboard sessions** | The Discord OAuth tokens a session holds are encrypted at rest with **AES-256-GCM**, under a key derived by **HKDF** from `DASHBOARD_SESSION_SECRET`. Rotating that secret signs everybody out — the intended response to a leak. The session itself is kept only as a **SHA-256 digest** of its cookie, so a copy of the database signs nobody in. |
| **Signing in**         | A random `state` and a **PKCE (S256)** verifier ride in an HttpOnly cookie that lasts ten minutes, and the state is compared in constant time, so a crafted callback cannot bind somebody else's Discord account.                                                                                                                                   |
| **Message activity**   | Insights count messages per channel, member and hour — **the text is never read or stored**, and counts expire after 30 days.                                                                                                                                                                                                                       |
| **Command usage**      | Counted per command, server and day, with **no user IDs**. Who ran a command in a server is kept **30 days** for the owner, **never with what was typed**. Screen views carry no server or user ID; server counts, no user ID.                                                                                                                      |
| **`/ask` questions**   | Never logged or stored. Answers are written help articles, so no model output reaches a reader, and every answer is checked for secrets on the way out.                                                                                                                                                                                             |
| **Verification codes** | Short-lived; MongoDB evicts a pending code after fifteen minutes.                                                                                                                                                                                                                                                                                   |
| **IP addresses**       | Not stored, and nothing records a location, device or browser.                                                                                                                                                                                                                                                                                      |

### Every command passes the same gates

Slash and prefix commands run through one chain in `src/core/checks.ts`, in this order, before any command code
runs:

1. **Owner only** — refused first for anybody not in `DISCORD_OWNER_IDS`, and the attempt is recorded
2. **Paused** — the owner console's pause stops everything
3. **Blacklist** — a bot-wide block on an account, which may still run `/delete-my-data`
4. **Switched off** — the command itself, the music system or the casino, in this server or everywhere
5. **Server only** — commands that make no sense in a DM
6. **NSFW** — commands kept to age-restricted channels
7. **Member permissions** — what the command's own Discord permission asks of the person
8. **Bot permissions** — what the bot needs to carry it out, named when missing
9. **Cooldown** — keyed per server, command and person

**Owner-only commands refuse everybody else first, and say so.** An attempt is logged and posted to the eval log
channel. `/eval` checks ownership a second time inside the command, runs in a separate VM context with a
five-second limit on synchronous code, posts every run with its full code, and is never reachable from the
dashboard.

## 🖥️ The web dashboard

The dashboard is **off by default**. Turned on, it is guarded in layers, each with a test that was seen to fail:

| Layer                       | What it does                                                                                                                                               |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Content Security Policy** | `script-src` has no `'unsafe-inline'` or `'unsafe-eval'`, plus `frame-ancestors 'none'`, `nosniff`, `no-referrer` and HSTS                                 |
| **Addresses**               | Only `DASHBOARD_BASE_URL`'s public name is answered, so a domain pointed at your machine reads nothing                                                     |
| **CSRF**                    | A double-submit token on every write, compared with `timingSafeEqual`                                                                                      |
| **Validation**              | Every parameter, query and body goes through zod; nothing reads raw input                                                                                  |
| **Server access**           | Manage Server is checked against Discord **live, on every request**, so losing it locks you out on your next click                                         |
| **Reach**                   | An action asks what its command asks — Kick Members to kick — and every channel and role named must belong to that server                                  |
| **Owner console**           | Answers **404** to anybody not in `DISCORD_OWNER_IDS`, and its code is only ever served to an owner's session                                              |
| **Blacklist**               | A blocked account reaches only who it is, signing out and Delete my data; every other route answers 403                                                    |
| **Rate limiting**           | A bounded fixed window per session, falling back to the address                                                                                            |
| **Cookies**                 | Set in one place, `SameSite=Lax`, `HttpOnly` but for the CSRF token, and `Secure` and named `__Host-` outside development, so a subdomain cannot plant one |

The full model, and the rules that are easy to break silently, are in
[`conventions/dashboard/security-layer.md`](conventions/dashboard/security-layer.md) and the files beside it.

## 🛠️ Self-hosting checklist

- [ ] **Give the bot only the permissions it needs.** It checks its own permissions before acting and reports what
      is missing.
- [ ] **Keep `DISCORD_OWNER_IDS` to accounts you control.** Owner commands include `/eval`.
- [ ] **Leave `DASHBOARD_BIND` at `127.0.0.1`** unless a reverse proxy with HTTPS is in front of it.
- [ ] **Set `DASHBOARD_TRUST_PROXY=true` only behind a proxy you control** — trusting `x-forwarded-for` without one
      lets anyone forge their rate-limit bucket.
- [ ] **Use `https://` in `DASHBOARD_BASE_URL`** once you have a certificate.
- [ ] **Never commit `.env`.** If a token leaks, reset it in the Developer Portal straight away; deleting the commit
      is not enough.

## 🔍 Dependency scanning

| When              | What runs                                                          | On failure                           |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------ |
| Every push and PR | `npm run audit` — `better-npm-audit` at **high**, reading `.nsprc` | The build fails                      |
| Every night       | The tests again, `npm run audit`, and **Snyk** reading `.snyk`     | An issue labelled `ci-failure` opens |

Snyk is `continue-on-error`, so a quota or permission hiccup on Snyk's side cannot fail the pipeline, and it is
skipped with a notice while the `SNYK_TOKEN` secret is unset.

### Suppressions expire

`.nsprc` (npm audit) and `.snyk` hold anything deliberately not acted on. Every entry needs three things, and an
entry missing any of them should be removed:

1. **Why** it cannot be fixed now.
2. **The version that fixes it**, so there is something to wait for — or, when no release fixes it yet, the words
   `no fixed release yet`, and an expiry within 90 days instead of a year.
3. **A hard expiry**, so the suppression cannot rot into a permanent blind spot.

`tests/config/suppressions.test.ts` reads both files and fails on an entry missing any of the three.

Nothing is suppressed today. A fix that a pin in `overrides` can reach, below, is always preferred to a suppression.

### Version pins

`overrides` in `package.json` pins transitive dependencies. npm does not allow comments there, so the reasons live
here. Each one should be dropped the moment its parent updates — check when a dependency bump lands.

| Pin                                                | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `glob: $glob`                                      | test-exclude 7 asks for glob `^10`, inside the range (9.0.0–14.0.1) of the advisory about cancelling with an AbortSignal, and older parents still ask for v7, which warns on install. Pinned to the version this project already uses.                                                                                                                                                                                                                                                                                                                   |
| `serialize-javascript: ^7.1.3`                     | Reached through discord-giveaways, which asks for `^6.0.0`. 7.1.3 fixes GHSA-m5mm-p8h7-m29v; older releases also carry a prototype-pollution advisory.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `brace-expansion: ^5.0.12`                         | Reached through minimatch, which glob, ESLint and jest all load and which asks for `^5.0.8`. 5.0.12 fixes GHSA-qhr7-859c-m2p7, GHSA-6j4f-fj2g-mc7p and GHSA-q2hr-2g5m-vwhr.                                                                                                                                                                                                                                                                                                                                                                              |
| `ajv` → `fast-uri: ^3.1.9`                         | Reached through better-npm-audit → table → ajv, which asks for `^3.0.1`. 3.1.9 fixes GHSA-7p8r-x3mc-p8w7, GHSA-w74x-v6f9-j3xg, GHSA-xhq7-xmqj-769h, GHSA-wjr9-j795-jxcr and GHSA-333x-w4r6-6crp. Scoped to ajv, because fastify's ajv-compiler asks for fast-uri `^4` and a pin for everybody forced it back onto 3.                                                                                                                                                                                                                                     |
| `js-yaml: ^4.3.2`                                  | Reached through commitlint → cosmiconfig. 4.3.1 fixes GHSA-5p4m-2wfm-xmqj, which the advisory's range ends before.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `@istanbuljs/load-nyc-config` → `js-yaml: ^3.15.1` | The same advisory on the 3.x line, reached through jest's coverage plugin. Scoped, because 3.x and 4.x have different APIs.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `undici@^5: ^6.29.2`                               | discord-html-transcripts 3.2.0 pins undici v5, which has open advisories. v6 is API-compatible, and `^6.29.2` fixes GHSA-rfgv-xxqx-mfg5, GHSA-4qv8-2p9j-2685 and GHSA-xjj6-f33q-929c, and the certificate checks GHSA-fgj4-8x8v-fqhm and GHSA-5p8q-mfqp-v63m with the parser crash GHSA-h5rf-4xrf-76mc, which discord.js's own `^6.27.0` reaches too. Keyed on v5 so jsdom's v7 is left alone, and at the top level because npm 11.6, which Node 24.11 ships, reports a pin nested under a package with peers as a false peer conflict on every install. |
| `jsdom: ^29.1.1`                                   | jest-environment-jsdom 30.5.2, its latest, still asks for jsdom 26, whose `whatwg-encoding` is deprecated and warns on every install. 29 is the newest that supports Node 24.11; 30 needs 24.15. Test-only.                                                                                                                                                                                                                                                                                                                                              |
| `discord-giveaways` → `deepmerge-ts: ^8.0.1`       | Its latest release, 6.0.1, asks for `^4.2.1`. 8.0.0 fixes GHSA-ggr8-5vv4-36mx, and the `deepmerge` and `deepmergeCustom({ mergeArrays: false })` calls it makes give the same results on 8.                                                                                                                                                                                                                                                                                                                                                              |
