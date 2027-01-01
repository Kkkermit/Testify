# How to make a Discord bot with a web dashboard

A dashboard is a website where somebody signs in with Discord and changes a bot's settings for the servers they run.
Below is a whole one in a single file: one page, one setting, and a slash command that uses it. After it are the
mistakes that let the wrong person in, and where Testify's own dashboard handles each.

## One program or two?

Run the website inside the bot. The bot already knows which servers it is in, who is in them and what each person may
do, so the page can ask it directly. Two programs need a second login to the database, a way to tell the bot that a
setting changed, and twice the hosting. Testify has run its website and dashboard from the bot's own process since its
TypeScript rewrite, with [one function](../../src/api/server.ts) that starts the web server once the bot is online.

Split them when the bot is big enough to need sharding, since each shard then knows only its own servers.

## A small dashboard that works

You need Node.js 22.12 or newer, and a Discord application with a bot in it. In the
[Developer Portal](https://discord.com/developers/applications), open **OAuth2**, add
`http://localhost:3000/callback` under **Redirects**, and copy the client ID and secret.

```bash
npm install discord.js@14 hono @hono/node-server
```

Use a new application to try it: the code replaces every slash command the bot has. Invite it to a server you manage,
with the **bot** and **applications.commands** scopes.

Save this as `dashboard.mjs`:

```js
import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import { Client, Events, GatewayIntentBits, PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { html } from "hono/html";

const { DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, BASE_URL = "http://localhost:3000" } = process.env;
const API = "https://discord.com/api/v10";
const redirect_uri = `${BASE_URL}/callback`;

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const sessions = new Map(); // session id → Discord user id. Use a database, or a restart signs everybody out.
const greetings = new Map(); // server id → its greeting. The same goes for this.

const app = new Hono();

app.get("/login", (c) => {
	const state = randomBytes(16).toString("hex");
	setCookie(c, "state", state, { httpOnly: true, sameSite: "Lax", maxAge: 600 });
	const query = { client_id: DISCORD_CLIENT_ID, response_type: "code", scope: "identify", redirect_uri, state };
	return c.redirect(`https://discord.com/oauth2/authorize?${new URLSearchParams(query)}`);
});

app.get("/callback", async (c) => {
	const { code, state } = c.req.query();
	if (!code || !state || state !== getCookie(c, "state")) return c.text("Please sign in again.", 400);

	const client_id = DISCORD_CLIENT_ID;
	const client_secret = DISCORD_CLIENT_SECRET;
	const grant = { client_id, client_secret, grant_type: "authorization_code", code, redirect_uri };
	const answer = await fetch(`${API}/oauth2/token`, { method: "POST", body: new URLSearchParams(grant) });
	if (!answer.ok) return c.text("Discord refused that sign-in.", 502);

	const { access_token } = await answer.json();
	const headers = { Authorization: `Bearer ${access_token}` };
	const user = await (await fetch(`${API}/users/@me`, { headers })).json();

	const id = randomBytes(32).toString("hex");
	sessions.set(id, user.id);
	const secure = BASE_URL.startsWith("https:");
	setCookie(c, "session", id, { httpOnly: true, sameSite: "Lax", secure, maxAge: 7 * 24 * 60 * 60 });
	return c.redirect("/");
});

/** Asked of Discord every time, so somebody who loses the permission loses the page with it. */
async function manages(guild, userId) {
	const member = await guild.members.fetch({ user: userId, force: true }).catch(() => null);
	return member?.permissions.has(PermissionFlagsBits.ManageGuild) === true;
}

app.get("/", async (c) => {
	const userId = sessions.get(getCookie(c, "session"));
	if (!userId) return c.html(html`<a href="/login">Sign in with Discord</a>`);

	const forms = [];
	for (const guild of client.guilds.cache.values()) {
		if (!(await manages(guild, userId))) continue;
		forms.push(
			html`<form method="post" action="/servers/${guild.id}">
				<h2>${guild.name}</h2>
				<label>Greeting <input name="greeting" maxlength="200" value="${greetings.get(guild.id) ?? ""}" /></label>
				<button>Save</button>
			</form>`,
		);
	}
	return c.html(
		html`<h1>Your servers</h1>
			${forms}`,
	);
});

app.post("/servers/:id", async (c) => {
	const userId = sessions.get(getCookie(c, "session"));
	const guild = client.guilds.cache.get(c.req.param("id"));
	if (!userId || !guild || !(await manages(guild, userId))) return c.text("You cannot change that server.", 403);

	const { greeting } = await c.req.parseBody();
	greetings.set(guild.id, String(greeting ?? "").slice(0, 200));
	return c.redirect("/", 303);
});

client.once(Events.ClientReady, async () => {
	await client.application.commands.set([{ name: "hello", description: "Says this server's greeting" }]);
	serve({ fetch: app.fetch, port: 3000, hostname: "127.0.0.1" });
	console.log(`Ready. Open ${BASE_URL}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
	if (!interaction.isChatInputCommand() || interaction.commandName !== "hello") return;
	const content = greetings.get(interaction.guildId) || "Hello!";
	await interaction.reply({ content, allowedMentions: { parse: [] } });
});

await client.login(DISCORD_TOKEN);
```

Put the three secrets in a file called `.env`, as `DISCORD_TOKEN=`, `DISCORD_CLIENT_ID=` and `DISCORD_CLIENT_SECRET=`,
then start it:

```bash
node --env-file=.env dashboard.mjs
```

Open `http://localhost:3000`, sign in, save a greeting, and type `/hello` in that server.

## What goes wrong in most dashboards

- **Trusting the list of servers from sign-in.** Discord's `guilds` scope tells you which servers somebody manages at
  the moment they sign in. Demote them a minute later and the list still says yes. Use it to draw a menu, and ask for
  the member again on every page and every save, as `manages` does above. In Testify that is
  [`requireGuild`](../../src/api/middleware/session.ts), which every server route passes through.
- **Reading the server's ID from the form.** If the address says one server and the body says another, somebody will
  send both. Take it from the address only.
- **Skipping `state`.** Without it, a stranger can send your user a link that signs them in to the stranger's account.
  The state in the cookie has to match the one that comes back.
- **Letting another site press Save.** `sameSite: "Lax"` stops a form on another site from sending your cookie. A
  dashboard with an API needs a CSRF token as well.
- **Showing typed text as HTML.** A server can be called `<img src=x onerror=…>`. The `html` helper above escapes what
  you put in it; joining strings together does not.
- **Going further than Discord would.** Somebody with Manage Server who cannot ban people in Discord should not be
  able to on your website. Ask for the permission the command asks for.
- **Opening it to the internet by accident.** The example listens on `127.0.0.1`, which only your own computer can
  reach. Put a web server with HTTPS in front before you share it, set `BASE_URL` to its address, and add that address
  plus `/callback` under **Redirects**.
- **Asking about every server.** The example checks each server the bot is in, which is fine for a handful. With more,
  add the `guilds` scope and check only the servers on both lists.

## Growing it

The example forgets everything when it restarts. Keep the sessions and settings in a database, and store only a hash
of each session ID, so a leaked backup signs nobody in. Give each session an end date there too: the example only
expires the cookie.

Testify's dashboard has a screen for nearly every feature, built with React and served by the same process. It is
MIT-licensed, so you can read it or start from it: the [API](../../src/api), the [screens](../../dashboard/src/features),
[how it is kept safe](../conventions/dashboard/security-layer.md), and
[how to run it](../website-and-dashboard.md).
