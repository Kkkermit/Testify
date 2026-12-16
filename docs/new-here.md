# New here?

This page is for you if Discord bots, coding, GitHub or open source are new to you. It explains the words the other
pages use, and where to begin.

## Two ways to use Testify

1. **Add the bot that is already running.** Click
   [Invite Testify](https://discord.com/oauth2/authorize?client_id=1211784897627168778&permissions=1374821936374&scope=bot+applications.commands),
   choose a server where you have the **Manage Server** permission, and it joins. Nothing to install. Type `/help` to
   see what it can do.
2. **Run your own copy.** You download the code and run it on your own computer or a server you rent. Your copy has
   its own name and picture, and you can change anything about it. [Setting up Testify](setup.md) walks you through it
   step by step.

## Words you will see

### Discord

| Word             | What it means                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Bot              | A Discord account controlled by a program instead of a person                                                                                    |
| Application      | What you create in the [Developer Portal](https://discord.com/developers/applications) to make a bot. It holds the bot's name, picture and token |
| Token            | The bot's password. Whoever has it controls the bot, so keep it secret                                                                           |
| Server, or guild | A Discord server. The code and Discord's documentation call servers "guilds"                                                                     |
| Slash command    | A command typed with `/`, such as `/help`. Discord shows a menu of them as you type                                                              |
| Prefix command   | A command typed as an ordinary message starting with a prefix, such as `t?help`                                                                  |
| Intents          | Switches in the Developer Portal that let a bot receive certain things, such as the text of messages                                             |
| Permissions      | What a member or a bot is allowed to do in a server, such as **Kick Members** or **Manage Server**                                               |
| Owner            | In this project, the person running a copy of the bot. Their Discord ID goes in `DISCORD_OWNER_IDS`                                              |

### Running the code

| Word        | What it means                                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| Terminal    | A window where you type commands. On Windows it is PowerShell or Terminal; on macOS, Terminal; on Linux, your terminal app |
| Node.js     | The program that runs the bot. The bot is written in TypeScript, which is JavaScript with types                            |
| npm         | Comes with Node.js. `npm ci` installs the code the bot depends on, and `npm run <name>` runs one of the project's scripts  |
| `.env` file | A text file holding your settings and secrets, such as the bot's token. It stays on your computer                          |
| MongoDB     | The database where the bot keeps balances, warnings, settings and the rest                                                 |
| Build       | Turning the TypeScript source into plain JavaScript in the `dist/` folder, which `npm start` runs                          |

### GitHub and open source

| Word         | What it means                                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| Git          | A program that records every change made to the code                                                                  |
| GitHub       | The website that hosts this project's code, its issues and its pull requests                                          |
| Repository   | The project's folder of code and its history. This page is part of one                                                |
| Clone        | Download a repository to your computer with `git clone`                                                               |
| Fork         | Your own copy of the repository on GitHub, which you can change freely                                                |
| Branch       | A separate line of changes. Here, `main` is the released code and `develop` is where new work is collected            |
| Commit       | A saved set of changes, with a message saying what changed                                                            |
| Pull request | A request to add the changes on your branch to the project. Maintainers review it before it is merged                 |
| Issue        | A bug report, question or idea, on the [Issues](https://github.com/Kkkermit/Testify/issues) tab                       |
| Open source  | The code is public and anyone may use it, change it and suggest changes, under the terms of its licence               |
| Licence      | Testify uses the [MIT licence](../LICENSE): you can do almost anything with it, as long as the copyright notice stays |

## Making your first contribution

You don't need to write code to help. Reporting a bug clearly, fixing a typo in these docs or translating the dashboard
are all contributions.

1. **Find something to work on.** Issues labelled
   [good first issue](https://github.com/Kkkermit/Testify/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
   are picked for newcomers. Leave a comment on the issue so others know you are on it. For something new, open an
   issue first and describe it, so nobody spends time on a change that won't be merged.
2. **Fork the repository.** Click **Fork** at the top of the
   [repository page](https://github.com/Kkkermit/Testify). GitHub's guide to
   [forking a repository](https://docs.github.com/en/get-started/quickstart/fork-a-repo) explains each step.
3. **Clone your fork and start a branch from `develop`:**

   ```bash
   git clone https://github.com/<your-username>/Testify.git
   cd Testify
   git remote add upstream https://github.com/Kkkermit/Testify.git
   git fetch upstream
   git switch -c fix-setup-typo upstream/develop
   npm ci
   ```

4. **Make your change**, then run the same checks CI runs:

   ```bash
   npm run check
   ```

5. **Commit it.** Messages look like `fix: Correct the database step in the setup guide`: a type, a colon, and a
   sentence starting with a capital letter. `npm run commit` asks for each part. [Contributing](contributing.md#-commits)
   lists the types.
6. **Push your branch and open a pull request** into `develop`, not `main`:

   ```bash
   git push -u origin fix-setup-typo
   ```

   GitHub then shows a **Compare & pull request** button. Fill in the template: what you changed, why, and how to check
   it. GitHub's guide to
   [creating a pull request from a fork](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request-from-a-fork)
   shows where everything is.

7. **Answer the review.** A maintainer may ask for changes. Push more commits to the same branch and the pull request
   updates itself.

[Contributing](contributing.md) has the full guide, including how the code is organised and the house style. Please read
the [code of conduct](code-of-conduct.md) too.

## Getting help

Ask in the [Discord server](https://discord.gg/xcMVwAVjSD). No question is too basic. To report a bug or suggest a
feature, [open an issue](https://github.com/Kkkermit/Testify/issues/new/choose) and pick the matching form.
