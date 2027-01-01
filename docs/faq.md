# Questions and troubleshooting

## Questions

### Does it cost anything?

No. Every feature is free, and there is no premium tier, whether you add the running bot or host your own copy. For
your own, MongoDB Atlas has a free tier that is enough for most servers, so you only pay if you outgrow it or rent a
server to run the bot on.

### Can one bot do tickets, levels, music and a casino?

Yes. Testify has all four, along with moderation, an economy, giveaways and welcome messages, set up in Discord or on one
web dashboard. Switch off any you don't want. [Every feature](features.md) is listed with what it does.

### How is Testify different from MEE6, Dyno or Carl-bot?

Every feature is free, the code is open, and you can run your own copy under your own name.
[Testify as an alternative to MEE6, Dyno and Carl-bot](comparison.md) lists the command for each job, and what Testify
can't do.

### Can I use it to learn discord.js, or as a template for my own bot?

Yes. Each command is one TypeScript file that runs as both a slash command and a prefix command, the bot finds a new
command file on its own, and the code is MIT-licensed. [Source code to build on](articles/typescript-discord-bot-source-code.md)
takes you from a fork to your first command. To see how one file does both jobs, read
[slash and prefix commands from the same code](articles/one-command-two-surfaces.md), then copy a file in `src/commands/`.
[How the code fits together](contributing.md#how-the-code-fits-together) explains the layout.

### Do I need to know how to code?

Not to run it. Setting up and running the bot doesn't touch the code. To add your own command, some JavaScript is enough:
copy a file in `src/commands/` and change it. TypeScript's types will tell you about many mistakes before you start the
bot.

### My slash commands don't show up in Discord

Usually one of three things:

1. **Discord is showing an old list.** The bot registers its commands straight away, but the Discord app keeps the list
   it saw last. Reload Discord with Ctrl+R (Cmd+R on a Mac).
2. **The bot was added without `applications.commands`.** Add it again with both `bot` and `applications.commands`
   ticked in the URL Generator.
3. **Start-up failed before the commands were registered.** Check the terminal for an error.

If Discord shows commands that no longer exist, run `npm run commands:clear` and start the bot again.

### Prefix commands don't work

Run `/prefix`, which shows the server's prefix and whether prefix commands are switched on. If both look right, check that
**Message Content Intent** is still on in the Developer Portal: the bot won't start without it, but if it is switched off
later, messages arrive empty and the log says so.

### Can I use only slash commands?

Yes. Run `/prefix` in each server and switch text commands off.

### Which privileged intents does it need, and why?

Two. **Message Content**, because prefix commands, the link filter, levelling and counting read messages. **Server
Members**, for welcome messages, roles given on join and member counters. The bot won't start without both, and says
so if either is off. It never asks for **Presence**.

### Can I switch off commands I don't want?

Yes, all but `/help`, `/privacy` and `/delete-my-data`. On the dashboard's **Commands** screen you can switch a command
off in one server, and the bot's owner can switch it off in every server. To remove a whole feature, such as music or the casino, see
[Switching features off](features.md#switching-features-off). Or delete the command's file: the bot runs without
it, and `npm run check` names the lists that still mention it.

### What is the difference between `npm run dev` and `npm start`?

`npm run dev` runs the bot from the source code, restarts it when you save a file, and reads `.env.development`, so it
can run a separate test bot. `npm start` runs the compiled code in `dist/` and reads `.env`. Run `npm run build` before
`npm start`.

### Where can I host it?

Anywhere a program can keep running: a VPS, a Raspberry Pi, Railway, Fly.io, Render, or a computer at home. Serverless
hosts such as Vercel, Netlify and Cloudflare Workers can't run it, because the bot keeps a connection to Discord open the
whole time. [Hosting](hosting.md) has the details.

If you'd rather not run it yourself, [Blip Host](hosting.md#blip-host) is a paid service that sets Testify up for
you.

### How do I update to a newer version?

See [Updating to a new version](setup.md#updating-to-a-new-version).

### I leaked my token. What now?

Reset it straight away: Developer Portal, your application, **Bot**, **Reset Token**. Then put the new one in your
`.env`. If a database password leaked, change it in Atlas under **Database Access**. Deleting the commit isn't enough:
treat anything that was ever pushed to GitHub as public.

### Can I use it for my own bot, or rename it?

Yes. Testify is released under the [MIT licence](../LICENSE): you can use it, change it, rename it, run it for your
own servers and even sell it. The condition is to keep the copyright notice in [`LICENSE`](../LICENSE), which names
the original author, with every copy or fork you share.

The bot takes its name and picture from your Discord application, so renaming it happens in the Developer Portal.
[Make it your own](customising.md) covers your links, the default prefix and keeping a fork up to date.

## Troubleshooting

| What you see                                                            | What to do                                                                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `The bot is not configured yet`                                         | The message lists the settings that are wrong. Optional ones can be left blank                                                  |
| `There is no .env file yet`, but you made one                           | Windows may have saved it as `.env.txt`. Turn on **File name extensions** in Explorer's **View** menu and rename it             |
| `Cannot find module` … `dist/index.js`                                  | The bot is not compiled yet. Run `npm run build`, then `npm start`                                                              |
| `running scripts is disabled on this system`                            | PowerShell is blocking npm. Use Command Prompt, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once               |
| `Node could not look up the database's address`                         | Your network can't look up the Atlas address. Try another network, or Atlas's non-SRV connection string                         |
| `The database rejected your username or password`                       | The password in `MONGODB_URI` is wrong. It is the database user's from Atlas, not the one you sign in with                      |
| `Two privileged intents are switched off`, or `Used disallowed intents` | Turn on the two privileged intents in the Developer Portal                                                                      |
| `An invalid token was provided`                                         | The token is wrong, or was reset since. Copy a new one from the Developer Portal, under **Bot**                                 |
| `The application did not respond`                                       | The bot is offline, or took longer than the three seconds Discord allows. Check the terminal for an error                       |
| `Missing Access` or error `50001`                                       | The bot can't see that channel. Give its role **View Channel** there                                                            |
| `Missing Permissions` or error `50013`                                  | The bot's role lacks a permission, or sits below the role or member it should change. Move it up in **Server Settings → Roles** |
| `You have … commands and Discord allows 100`                            | You added too many commands of your own. Move some under a shared parent command                                                |
| `EBADENGINE` during install                                             | Your Node.js is older than 24.11. Install a newer one, or run `nvm use`                                                         |
| `Sign in to confirm you're not a bot`                                   | YouTube is refusing the computer the bot runs on. Run `npm run music:setup`, or set `/play` to SoundCloud only                  |
| `ECANCELED`, or the bot keeps restarting itself                         | The project is in a synced folder such as iCloud Drive. Move it, or rename the folder to end in `.nosync`                       |

Music has [a page of its own](articles/discord-music-bot-not-working.md), including close code `4017`.

Still stuck? Ask in the [Discord server](https://discord.gg/xcMVwAVjSD) or
[open an issue](https://github.com/Kkkermit/Testify/issues/new/choose).
