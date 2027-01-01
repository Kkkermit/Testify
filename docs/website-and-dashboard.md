# The website and the dashboard

The bot can serve two web pages from the same program:

- **The website** is public. It has a landing page, these docs, a browser for the source code, and the status and
  appearance pages. It is on unless you switch it off.
- **The dashboard** is where server admins change the bot's settings after signing in with Discord. It is off unless you
  switch it on.

Both are served by the bot itself, so there is no second program to run.

## The website

After `npm run build`, `npm start` serves the website at `http://localhost:3000`. While you work on it, `npm run dev:all`
serves it at `http://localhost:5174`. It listens on `DASHBOARD_PORT` and `DASHBOARD_BIND`, which by default keep it on
your own computer until you put a web server in front of it (see [Putting it on the internet](#putting-it-on-the-internet)).

| Setting             | What it does                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_ENABLED`      | `false` switches the website off, so the bot opens no port at all. It changes nothing while the dashboard is on, which serves the website too |
| `SITE_GITHUB_TOKEN` | Optional. A GitHub token raises GitHub's limit of 60 requests an hour and shows the repository's traffic                                      |
| `INDEXNOW_KEY`      | Optional. Tells Bing and other search engines which pages changed when the bot starts                                                         |

The docs on the website are this repository's own Markdown files, built into the page, so they always match the version
you run. The source code browser and the repository's numbers come from GitHub when somebody opens that page, and are
kept for an hour. The traffic chart needs a token with **Administration: read** on the repository. GitHub only keeps 14
days of traffic, so the bot saves each day it reads, for up to a year.

### Being found

Each public page is sent as readable HTML before the app loads, so search engines and AI tools that don't run
JavaScript can read it. With `DASHBOARD_BASE_URL` set to the site's public address, the bot also serves a sitemap at
`/sitemap.xml` with the day each page last changed, names it in `robots.txt`, and gives each page a canonical address.
[`/llms.txt`](https://llmstxt.org) lists the docs for AI tools, and each docs page is also available as Markdown at
`/docs/<page>.md`. If `www.` in front of your address reaches the bot too, visitors are sent on to the address without it.

The home page has its own address in each of the eight languages: `/` in English, and `/de`, `/es`, `/fr`, `/it`,
`/ja`, `/nl` and `/ru`. Each version tells search engines about the others, so a search in French can show the French
page.

The home page also tells search engines, in structured data, the bot's name, what it is, the release it runs, its
invite link and its logo. List your bot's other pages, such as a bot directory listing, in `profiles` in
`testify.config.json` ([Make it your own](customising.md#your-bots-other-pages)) and they are named as the same bot.

To get the site into search results sooner, add it to [Google Search Console](https://search.google.com/search-console)
and [Bing Webmaster Tools](https://www.bing.com/webmasters), and submit `https://<your-address>/sitemap.xml` in each.

[IndexNow](https://www.indexnow.org) goes further for Bing, Yandex, Seznam and Naver: with `INDEXNOW_KEY` set and
`DASHBOARD_BASE_URL` an `https://` address, the bot sends them the pages that are new or changed when it starts. Google
does not take part. The key is any 8 to 128 letters, digits or dashes you make up, and it is not a secret: the site
serves it at `/<key>.txt` so the search engines can check the pages came from you. To make one:

```bash
node -e "console.log(crypto.randomUUID())"
```

Leave it blank to send nothing. If IndexNow refuses or cannot be reached, the bot logs one warning and carries on.

## The dashboard

The dashboard has a screen for almost everything the bot does. It follows your device's light or dark setting, offers
twelve accent colours or one of your own, and comes in English, Spanish, German, French, Italian, Russian, Dutch and
Japanese. These choices are saved in your browser and affect nobody else.

Each person's picture opens their own account page: their profile, reminders, the browsers they are signed in on, what
they have changed in each server, and **Delete my data**.

<p align="center">
  <img alt="The server overview: member counts, a permission warning, which features are on, and recent changes" src="dashboard/screenshots/overview.png">
  <br><sub><b>Server overview</b>: what the bot is doing in a server, and what it is missing</sub>
</p>

<table>
<tr>
<td width="50%" valign="top"><img alt="The server picker: servers ready to configure, servers to add the bot to, and servers that need somebody else" src="dashboard/screenshots/guilds.png"><br><sub><b>Servers</b>: the ones you can set up, and the ones you can add the bot to</sub></td>
<td width="50%" valign="top"><img alt="Levelling settings in the light theme" src="dashboard/screenshots/levelling.png"><br><sub><b>Levelling</b>, in the light theme</sub></td>
</tr>
<tr>
<td valign="top"><img alt="Insights: server facts, messages a day, busiest hours and the most active channels and members" src="dashboard/screenshots/insights.png"><br><sub><b>Insights</b>: messages are counted, never stored</sub></td>
<td valign="top"><img alt="Warnings: what each warning does, warning a member by name, and the recent warnings" src="dashboard/screenshots/warnings.png"><br><sub><b>Warnings</b>: what each warning does, and warning someone by name</sub></td>
</tr>
<tr>
<td valign="top"><img alt="A member's page: their standing, money and level controls, warnings, and kick or ban" src="dashboard/screenshots/member.png"><br><sub><b>A member</b>: money, level, warnings, kick and ban</sub></td>
<td valign="top"><img alt="The status page: uptime, response times, 30 days of heartbeats and the services the bot depends on" src="dashboard/screenshots/status.png"><br><sub><b>Status</b>: open to anybody, with its checks and services for people signed in</sub></td>
</tr>
<tr>
<td valign="top"><img alt="Casino settings: the casino switch, a switch per game and the bet limits" src="dashboard/screenshots/casino.png"><br><sub><b>Casino</b>: open or close it, switch games off, set bet limits</sub></td>
<td valign="top"><img alt="Server settings as rows, each setting's name beside its control" src="dashboard/screenshots/settings.png"><br><sub><b>Settings</b>: the switches with no screen of their own</sub></td>
</tr>
<tr>
<td valign="top"><img alt="The help page: ask a question, first steps and what each section is for" src="dashboard/screenshots/help.png"><br><sub><b>Help</b>: answers from the written help articles</sub></td>
<td valign="top"><img alt="The appearance screen: theme, twelve accents and a colour of your own" src="dashboard/screenshots/appearance.png"><br><sub><b>Appearance</b>: theme, colour, motion and language</sub></td>
</tr>
<tr>
<td colspan="2" align="center"><img alt="The owner console's usage tab" src="dashboard/screenshots/owner-console.png" width="80%"><br><sub><b>Owner console</b>: usage by command and server, seen only by the bot's owners</sub></td>
</tr>
</table>

### Turning it on

The dashboard needs four settings. `npm run setup` sets all four in `.env`, and `npm run setup -- --dev` in
`.env.development`: it asks for the client secret and the address, turns the dashboard on, makes the session secret and
prints the redirect URL to paste into Discord.

| Setting                    | What it is                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `DASHBOARD_ENABLED`        | `true` to serve the dashboard                                                                                            |
| `DISCORD_CLIENT_SECRET`    | Developer Portal, your application, **OAuth2** tab                                                                       |
| `DASHBOARD_BASE_URL`       | The address people open: `http://localhost:3000` on your own computer, or `http://localhost:5174` with `npm run dev:all` |
| `DASHBOARD_SESSION_SECRET` | A long random string. `npm run secret -- --write` puts one in `.env`, and `-- --write --dev` in `.env.development`       |

Discord also needs to know where to send people after they sign in. On the same **OAuth2** tab, add a redirect: your
base URL with `/api/auth/callback` on the end, such as `http://localhost:3000/api/auth/callback`. `npm run setup` prints
the exact address, and so does the sign-in page if it is wrong.

To run the bot and the dashboard while you work on them:

```bash
npm run dev:all
```

Open `http://localhost:5174`. This reads `.env.development`. In production, `npm run build` then `npm start` reads `.env`
and serves the dashboard from the bot's own port.

If the dashboard is switched on but one of the other three settings is missing, the bot stops at start-up and names
every missing one. If the port is already taken, the bot keeps running without the dashboard and the log says which
port to change.

### Who can see what

Signing in shows you the servers where you have the **Manage Server** permission, and nothing else. The bot checks with
Discord on every click, so someone who loses the permission loses access at once. Each action needs the same permission
as its command: kicking someone from the dashboard needs **Kick Members**, as `/kick` does. A server's admins can also
give other members access to chosen screens.

The owner console is only for the user IDs in `DISCORD_OWNER_IDS`. To everybody else its pages don't exist.

Its **Audit trail** tab lists what was done with the bot and the dashboard over the last 30 days: every command and
what it was sent, every button, menu and form, every dashboard change, and every attempt at an owner-only command such
as `/eval`. One that was refused or failed says why. Beside it are the direct messages people sent the bot, kept for 90
days, which you can answer from there. A message in a mod mail conversation is never kept, because it belongs to that
server's staff. Each kind can be switched off on the **Control** tab, except owner-only commands and what is done in the
console itself.

### Putting it on the internet

The defaults keep the website and dashboard on your own computer:

- **`DASHBOARD_BIND` is `127.0.0.1`.** Only your own computer can open the page. Before changing it to `0.0.0.0`, put a
  web server with HTTPS in front of the bot, such as Caddy or nginx.
- **`DASHBOARD_TRUST_PROXY` is `false`.** Turn it on only when your own web server sits in front of the bot. Otherwise
  anyone could pretend to be someone else to get round the rate limits.
- **Use an `https://` address in `DASHBOARD_BASE_URL`** once you have a certificate. That turns on the browser
  protections that need HTTPS.
- **Changing `DASHBOARD_SESSION_SECRET` signs everybody out.** If it ever leaks, change it.

[Hosting](hosting.md) covers running the bot behind a web server. [Security](security.md) covers how the dashboard
protects itself, and the [dashboard guide](dashboard/guide.md) is for people changing its code.
