# Adding a command

Create **one file**. The loader finds it, `/help` lists it, and it works as both `/name` and `t?name`.

```ts
// src/commands/fun/coinflip.command.ts
import { defineCommand } from "@core/command";
import { reply, successEmbed } from "@lib/discord";

export default defineCommand({
	name: "coinflip",
	description: "Flips a coin.",
	category: "fun",
	aliases: ["flip", "cf"],
	async run(interaction) {
		const side = Math.random() < 0.5 ? "Heads" : "Tails";
		await reply(interaction, { embeds: [successEmbed(`🪙 ${side}!`)] });
	},
});
```

Full `Command` shape: `name`, `description`, `category` (required); then optional `options`, `subcommands`,
`aliases`, `permissions`, `botPermissions`, `cooldown` (ms), `guildOnly`, `ownerOnly`, `nsfw`, `private`, `run`,
`autocomplete`. `run` is optional when the command is nothing but subcommands.

Rules:

1. **`export default defineCommand({ … })`.** The loader fails start-up and names the file otherwise.
2. **`category` must be a key of `CATEGORIES`.** A typo is a compile error.
3. **Use `reply()` from `@lib/discord`**, never `interaction.reply` directly — it picks `reply` vs
   `editReply` vs `followUp` based on `deferred`/`replied`. Calling reply twice throws
   `InteractionAlreadyReplied`.
4. **Build embeds with `embed()` / `successEmbed()` / `errorEmbed()` from `@lib/discord`.** A
   `no-restricted-syntax` lint rule blocks bare `new EmbedBuilder()` outside the three files allowed to build
   them. What Discord would refuse is dealt with there, so a caller does not check for it: text is cut to Discord's
   limits, a blank title, description or author is left out, and so is a field with no value. A field that should say
   something when empty is given its own words.
5. **Throw `UserFacingError` for anything the user did wrong.** See [errors](errors.md).
6. **Guard with the declarative fields** (`guildOnly`, `permissions`, …) rather than hand-rolled checks in
   `run`. `checks.ts` handles them uniformly and the failure messages stay consistent. A permission is judged in the
   channel the command ran in, overrides included, as Discord judges it: `memberPermissions` is Discord's own figure
   on a slash command and `permissionsIn` on a prefix one, because a role's permission alone let the bot act where the
   channel had taken it away. A channel's override is enough only for what `HELD_PER_CHANNEL` in `checks.ts` lists;
   anything else has to be held across the server too, since Manage Permissions in one channel is the same flag as
   Manage Roles. A command that changes the channel it is given passes the permission to
   `channelOption`, and refuses with `requireBotCan` where the bot could not: whoever made a temporary voice channel
   manages it, and `/lock` typed there locked any channel in the server.
7. **Use `inGuild(interaction)` / `asMember(interaction)` / `inTextChannel(interaction)`** from `@core/command`
   to narrow types after `guildOnly: true`. They throw a `UserFacingError` rather than returning null.
8. Run `npm run docs:commands` afterwards, and `npm run i18n:commands`, then add the new strings to each file in
   `assets/locales/commands/`. The suite names every one missing.
9. **If it belongs to a feature a host can switch off, name it under that feature in `shared/src/botFeatures.ts`**,
   with its buttons, jobs and help articles. A command, button or event that imports a switchable feature's own
   `src/lib` folder without being declared under it fails `botFeatures.test.ts`.

**A command that posts where it is told checks the bot can post there first.** `botPermissions` is asked of the
whole server and `isSendable()` only of the channel's type — `'send' in this`, read out of discord.js — so a channel
the bot cannot see passed both and Discord refused the post with 50001, which reached the reader as an unexpected
failure. `requirePostable(channel, readerLanguage(interaction), [what the post needs])` refuses first, naming the
channel and each permission missing (`iNeedIn`). `missingToPost` is the one rule behind it and behind
`canPostInChannel` and the panels' `pickedChannelId`: View Channel, then Send Messages, or Send Messages in Threads for
a thread. A panel's channel picker asks the same of the person choosing (`memberMissingToPost`), because the bot then
posts there for them: a manager could otherwise aim a greeting or a log into a staff channel they cannot write in,
which the dashboard's `requireReach` already refuses. A command's `channel` option asks it too, in
`textChannelOption`: `/say` and `/announce` had posted in a staff channel for a manager who could not; a channel the
bot only acts on, such as `/sticky disable`'s, passes `"see"` and asks only that they can read it.

**A reason that reaches Discord's audit log goes through `auditReason`** in `src/lib/moderation/`, which cuts it to
Discord's 512 characters: past that Discord refuses the kick, ban, timeout or lock itself, and a moderator's name in
front of a 500-character reason is already past it.

**A bounded option is held on every surface.** Discord refuses a slash command's value outside its `min`, `max`,
`choices` or `maxLength`, but the prefix and the dashboard's runner read text, so `OptionReader` refuses it there
instead, and a choice typed in any case reads as the declared value. Nothing held the prefix to `min: 1` once, so
`t?lottery enter -1000` cost minus a thousand fees and paid the buyer. `prefix.test.ts` walks every bounded option
in the registry, just past its bound and on it, so a new command is covered with no edit.

**A link a member may not post is refused in what they type into a command too**, by `checkCommand`, since the bot would
post it for them. An option meant for a link, such as `/play`'s, says `takesLinks: true`; a command that needs a
permission is staff's and is not checked.

**`private: true` is how a command answers only the person who ran it**, set on the command or on one
subcommand and applied by `dispatch` — never a hand-written `MessageFlags.Ephemeral`. On a slash command every
reply, deferral and follow-up goes out ephemeral. A message cannot be private, so a prefix run instead deletes its
reply and the message that ran it after `PRIVATE_TIDY_MS` (20 seconds), with a `<t:…:R>` countdown saying so. The
prefix side drops only the ephemeral flag: dropping every flag took Components V2 with it, and Discord refused every
panel run with the prefix. `tests/core/privateCommands.test.ts` pins the list. Anything the bot edits through the
channel later — the music panel, the casino's card tables — stays public, because a private message can only be
edited through its own interaction.

**Discord caps top-level commands at 100.** When close to it, group: move the file into a `subcommands/` folder
(which the loader does **not** scan) and expose it from a parent with `asSubcommand`:

```ts
// src/commands/fun/fun.command.ts
import { asSubcommand, defineCommand } from "@core/command";
import dadJoke from "@commands/fun/subcommands/dadJoke.command";

export default defineCommand({
	name: "fun",
	description: "Jokes, generators and other nonsense.",
	category: "fun",
	subcommands: [asSubcommand(dadJoke, ["dadjoke"])],
});
```

The folded-in file stays an ordinary command file — nothing inside it changes, and it keeps its own name as a
prefix alias, so `t?dad-joke` still works alongside `/fun dad-joke`.
