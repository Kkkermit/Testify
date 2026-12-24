# Moderation cases number every action, wherever it came from

`/case` and the **Cases** screen. Four things about them are load-bearing:

- **`recordCase` is the one write.** `kickMember`, `banUser`, `unbanUser`, `timeoutMember`, `removeTimeout`,
  `issueWarning` and the step it takes, the softban, `revokeSoftban` and the honeypot all call it, so `/kick`, the
  dashboard and a warning's automatic step number the same way. The number comes from one `$inc` counter in
  `modcasecounters`, with a unique `{ guildId, number }` index, so two actions at once cannot share one.
- **A case never fails the action it records.** The kick has already happened, so `recordCase` catches every
  failure, logs it and returns null. Its post to the log channel goes out with `allowedMentions: { parse: [] }`.
- **Warnings written before cases existed are migrated on read.** `readCases` merges in every warning with no
  `caseNumber` as a case numbered `null`, so the list is whole with no migration script, and a warning written since
  carries the number of its case.
- **Cases are member records, kept like warnings.** `purgeCaseSettings` forgets only where cases are posted, and the
  privacy notice says so (`legal.storedL15`, `legal.retentionL16`).
