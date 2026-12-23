# A backup is the reader's own reads, and bringing one in is the screens' own writes

`/guilds/:id/backup` downloads a server's settings as a file, brings a file back in, or copies another server's
setup, all over the eighteen sections `RESTORABLE` already lists for Put back. Five things about it are load-bearing:

- **It has no route of its own.** `readServerSettings` asks each section's own read route as the reader, and
  `useApplyBackup` sends each section to its own write route, in turn, so `requireGuild`, `requireReach`, the
  permission each asks and its schema decide every part exactly as they decide the screen. A section the reader may
  not read is left out of a backup and the page names it; a write the route refuses is shown beside its section with
  the server's own words, and the rest still go.
- **A backup holds only what Put back could send** (`restorableFields`), and the names of the channels and roles it
  points at. Nothing that acts rather than stores, no messages and nobody's data.
- **A file is never uploaded, and nothing in it runs.** The browser reads it and `readBackupFile` in
  `@testify/shared` is the only way in, each check before the next part is read: at most `BACKUP_LIMITS.maxBytes`, a
  name ending `.json` with the type `application/json` or none, none of the first bytes of a program, script or archive
  (`PROGRAMS`: `.exe`, ELF, Mach-O, `#!`; `OTHER_FILES`: zip, gzip, rar, 7z, `.msi`, PDF), strict UTF-8, a JSON
  object, and no `__proto__`, `constructor` or `prototype` key anywhere. Then `backupDocument` takes nothing but its
  own keys, a section `RESTORABLE` lists with only that route's fields, and values that are text, a number, a switch or
  a short list of those; names are cleaned like any typed line, so one Discord allows but that reads as HTML, such as
  a role called `<Staff>`, is written with `‹` in place of `<` (`backupName`) and matched the same way, or its own
  download would not read back. What goes to the server is each section as its route's own
  schema made it (`planBackup`), never the file's values, and the route checks it again. There is deliberately no
  virus scanner: an allowlist refuses everything a scanner would and more, a scanner on the server would scan nothing
  because no file reaches it, and sending files to a scanning service would hand somebody's settings to a third party.
  `backup.test.ts` refuses a row of programs, scripts and crafted files, and each of the eleven checks was proved to
  turn it red.
- **Choosing a program or a script tells the owners, and blocks nobody.** The page reads a chosen file's first
  `BACKUP_LIMITS.reportedBytes` (8) before its name or its size, so `setup.exe` or a 100 MB binary is caught as surely
  as one renamed `.json`, and `runsAsProgram` sends those bytes, never the file, to `POST /guilds/:id/backup/program`.
  The route sits behind `requireGuild` and CSRF, judges the bytes again itself, and names `actorOf` and nobody else
  (the body holds only `head`, under a strict schema) in a post to the owners' log channel, at most once a minute per
  person and server (`AttemptThrottle`). It once blacklisted whoever chose one, which made the page a way to have
  somebody blocked by talking them into choosing a file, so the owners now decide with `/blacklist add`. An archive, a
  document or a picture is refused without a report, because those are chosen by mistake. The page says what
  choosing one does under the picker (`backup.programWarning`, `backup.toldToWarning`). `backupPentest.test.ts` attacks
  the route through the real app, fails on any blacklist write, and each of its defences was proved to go red.
- **Ids are moved by name** (`planBackup`): an id this server has is kept, otherwise the name the file stored is
  matched without regard to case against channels the reader can see and roles here, and anything with no match is
  left as it is and named. A category is matched only for a category field, since servers often name one after the
  channel inside it. A list where nothing matched is left alone rather than emptied, and a section with nothing
  left to send is reported as left as it is. A lottery nobody set up has no channel, which its route refuses, so it
  brings nothing at all (`neverSetUp`).
- **Nothing is written before the plan is shown**, each setting as it is now and as it would be, and only what is
  ticked. A section already the same here starts unticked, so copying from a server set up alike does nothing until
  somebody chooses otherwise.
- **Every section saved is an ordinary change**, recorded by its route, so the Changes page can put each one back.
