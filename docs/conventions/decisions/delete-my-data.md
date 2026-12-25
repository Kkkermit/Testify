# Delete my data wipes what is theirs, at once and for good

Anybody can delete everything the bot keeps about them, in every server: on the **Your data** tab of the dashboard's
account page (`/account?tab=data`)
or with `/delete-my-data` in Discord, both ending in `eraseAccount`. Each asks for their username or Discord ID back
(`confirmsName`, compared on the server) before anything goes. Nothing is held for a grace period and nothing can bring
it back, which both say before the button. Six things about it are load-bearing:

- **`ERASURE` in `src/database/repositories/accountRepository.ts` is the contract**, one line per field that names a
  person, saying whether its record is deleted, its id pulled from a list, its id and name replaced, or the record
  kept. `accountRepository.test.ts` walks every Mongoose schema, subdocument arrays included, and fails on a field
  ending `Id`, `Ids`, `By` or `Voters` that the map does not name, so a new feature cannot forget it. It was proved to
  go red. The integration half, which writes a record to every collection and erases it, needs MongoDB, so it runs on
  CI.
- **Moderation records about them are kept.** Warnings, cases, softbans and a blacklist entry protect the servers
  they are in, and deleting them would let anybody wipe their own record. The privacy notice says so
  (`legal.removalP3`) and `LegalPage.test.tsx` pins the claim to the `keep` lines in the map.
  **A blacklist entry above all:** only `/blacklist` and the owner console's Blacklist tab may add or lift one, both
  owner-only. `blacklistWriters.test.ts` fails on any other module that touches the model or imports `addToBlacklist` or
  `removeFromBlacklist`, the deletion included. Each of its guards was proved to go red.
- **What they did for a server stays, without them.** A case they opened, a ticket, a giveaway they hosted or a
  setting they changed keeps its place in the server's record, with the id replaced by `DELETED_USER_ID` ("0", which
  no Discord id is) and the name by `DELETED_USER_NAME`, because a required field would refuse an empty one.
  `profileLink` writes that name where Discord would show `<@0>`, and the dashboard's `personName` translates it.
- **Everything that remembers them in memory is told too.** `eraseAccount` drops their pending activity counts, the
  notifications hint and the away-note cache, waits for a thumbs up or read mark of theirs still on its way, takes down
  the idea posts the bot made for them (a post Discord will not delete is not worth failing over), and the route then
  ends every session they have and clears the cookies.
  It answers what became of the usage analytics, the one part that can be out of reach: when they were, the Discord
  message and the dashboard's home page say so and to run `/privacy erase` later, rather than that everything is gone.
- **It writes no audit record**, since a record of who erased themselves is the one thing that must not be left, and
  `/api/auth/erase` has a rate limit of its own (three a minute), because one request touches every collection.
- **The command answers only the person who ran it, and deletes nothing until the third step.** It is `private`, so a
  slash run is ephemeral, and a prefix run, which would answer in the open, sends the panel to their direct messages
  instead. The panel (`erasePanel`) says what goes and what stays, with **Cancel** and **Delete**; Delete only opens a
  form (`eraseConfirmForm`) saying it is the last step and asking for the username, and only a submit that matches
  calls `eraseAccount`. Discord's forms cannot hold buttons, which is why the warning with its buttons is a message
  and the form is the confirmation. `buttons/deleteMyData.ts` is `ownerOnly` and checks the presser again. The
  command is in `ALWAYS_ENABLED`, so no server can switch it off, and it is the one command `checkCommand` lets a
  blacklisted account run (`OPEN_TO_THE_BLACKLISTED`): the blacklist entry stays. Its refusal of every other command
  says so, and names the owners Discord can find (`ownerContacts`) as the people to ask.
  `deleteMyData.test.ts` pins every step, and Delete erasing straight away was proved to turn it red.
