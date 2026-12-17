# Whoever adds the bot gets one message, and nothing about it can fail the join

`guildCreate` runs `greetInviter` beside the log post, and neither waits on the other. Four things about it are
load-bearing:

- **The adder is read, never guessed, whichever way they added it.** An invite link, the Add App button on the bot's
  profile and the App Directory all write the same `BotAdd` audit entry, so `findInviter` reads that first, asking once
  more after `AUDIT_RETRY_MS` because Discord writes it a moment after the join arrives; `pickBotAdd` takes only the
  newest entry for this bot that is under ten minutes old, since a bot added before has older ones. Without View Audit
  Log it reads the bot's own integration, whose `user` is the adder, and without Manage Server either it writes to the
  owner. The entry can carry a partial user, so the person written to is fetched whole.
- **Closed direct messages are the person's choice.** `CannotSendMessagesToThisUser` is a `debug` line and anything
  else a `warn` saying the bot joined normally; nothing is thrown into the event.
- **Bots, blacklisted accounts and a host who set `greetInviter: false` get nothing.** Nothing about the greeting is
  stored, and the privacy notice says so (`legal.messagesP6`).
- **The message is built by `inviterGreeting`, a pure function**: `/help` and the server's prefix, the dashboard's
  setup checklist when the dashboard is on and every feature's setup command when it is not, `/prefix`, and the
  project's links from `projectLinkButtons`. A copy with a `hostingPartner` adds its **Run your own copy** button and
  the affiliate note (`partner` in `GreetingFacts`); a copy without one shows neither.
