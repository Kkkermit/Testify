# Multi-guild rules

**The bot is multi-guild.** The only single-guild behaviour is command _registration_ when
`DISCORD_DEV_GUILD_ID` is set, which is a development convenience.

Rules:

1. **Every schema carries `guildId`, and every query filters on it** — `{ guildId, userId }`. Never query by
   `userId` alone for per-guild data.
2. **Seven deliberate exceptions:** the blacklist (a bot-owner-level ban list, global by design), the user profile
   (about the person, not the server), reminders (somebody's own, so `/remind list` shows every one they have wherever
   they set it, and every lookup filters on `userId` instead), when somebody last read the bot's notifications and the
   thumbs up they gave them (which are about the bot, not a server), an analytics opt-out (which covers the person
   everywhere), and the audit trail and the direct messages kept with it, which only the bot's owners read. Do not "fix"
   these.
3. **In-memory state must be guild-keyed.** `gameKey(guildId, userId)`, and command cooldowns are keyed
   `guildId:command:userId`. A global cooldown key was a real bug: since the economy is per-guild, `/beg` in one
   server blocked `/beg` in another.
4. **Never cache a guild-specific setting in a module-level variable.** Read it per interaction.
5. **A job that scans across guilds is correct** — `lotteryDraw` finding every due draw is the intended shape. So
   is Delete my data, which is about one person everywhere.
