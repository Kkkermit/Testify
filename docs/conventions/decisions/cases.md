# Moderation cases number every action, wherever it came from

`/case` and the **Cases** screen. Seven things about them are load-bearing:

- **`recordCase` is the one write.** `kickMember`, `banUser`, `unbanUser`, `timeoutMember`, `removeTimeout`,
  `issueWarning` and the step it takes, the softban, `revokeSoftban` and the honeypot all call it, so `/kick`, the
  dashboard and a warning's automatic step number the same way. The number comes from one `$inc` counter in
  `modcasecounters`, with a unique `{ guildId, number }` index, so two actions at once cannot share one.
- **A case never fails the action it records.** The kick has already happened, so `recordCase` catches every
  failure, logs it and returns null. Its post to the log channel goes out with `allowedMentions: { parse: [] }`.
- **A softban always ends, or a moderator hears that it did not.** Its record is written before the ban, and only three
  things close it: the unban, a permanent ban, or Discord refusing the ban. When Discord never answers, `confirmed`
  asks it again whether the ban stands, and while nobody can say, the record stays and the job settles it. An unban's
  event can come seconds late, so `closeLiftedSoftban` closes a record only when Discord says nobody is banned or a ban
  that is no softban stands, which its reason tells (`endsByItself`). When the job is refused, `tellSoftbanStuck` tells
  the case log once, or else the moderator who gave it, or else the server's owner.
- **A lookup that failed is not an answer.** `banOn` asks Discord and never the cache, which is wrong until the gateway
  catches up, and `memberIn` is null only when Discord says somebody is not here. A failed member lookup once read as
  "they have left", which skipped the role check, and a moderator could ban somebody above them.
- **A command acknowledges before it acts.** The DM, the action and the case can take longer than the three seconds Discord
  waits, and a moderator told "the application did not respond" warns the member a second time.
- **Warnings written before cases existed are migrated on read.** `readCases` merges in every warning with no
  `caseNumber` as a case numbered `null`, so the list is whole with no migration script, and a warning written since
  carries the number of its case.
- **Cases are member records, kept like warnings.** `purgeCaseSettings` forgets only where cases are posted, and the
  privacy notice says so (`legal.storedL15`, `legal.retentionL16`).
