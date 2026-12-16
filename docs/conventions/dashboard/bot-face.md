# The dashboard wears the bot's face

`GET /api/bot` returns the application's own profile and every brand surface reads it, so a fork looks like its
own bot without a line of CSS. Two things about it are easy to get wrong:

- **The banner is not in the READY payload.** `client.user.banner` is undefined until the user is fetched over
  REST, so `botIdentity()` fetches once and caches for an hour. A failed fetch still yields the avatar.
- **The bot's own picture and banner are always what is drawn, never a built-in logo.** There is no logo component:
  a fork's sign-in screen once wore the shield whenever `/api/bot` had not answered, which under `npm run dev:all`
  is every bot restart. `useBotLook()` answers with the live profile, or until it lands the picture, banner and
  colour it last gave, which `rememberBotLook` keeps in `localStorage` beside the name; `rememberedBotLook` reads
  back only `https://cdn.discordapp.com` addresses and a `#rrggbb` colour, because storage holds whatever was last
  written to it. The tab's icon becomes the same picture (`showBotIcon`). With nothing remembered, or a CDN that will
  not load, `BotMark` draws the bot's initial, and a picture that failed is tried again once the address changes.
- **A restart is waited out like a connection.** `useBot` keeps asking every two seconds for a minute while the
  answer is `bot_connecting` or the development proxy's `api_down`, rather than giving up after two quick retries.

The endpoint takes no session because the sign-in screen needs it before one exists; it carries nothing beyond
the public profile, and a test pins the exact key set so nothing private drifts into it.
