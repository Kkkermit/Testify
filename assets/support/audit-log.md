---
id: audit-log
title: Logging server events
topic: setup
keywords: audit log, logging, logs, log channel, record events, message deleted, edited messages, joins, leaves, bans, track changes, separate log channels, who deleted, who banned
questions: How do I set up logging? | How do I log deleted messages? | How do I see who changed something? | How do I send different logs to different channels? | Why does the log not say who did it?
commands: audit-logging
related: moderation, honeypot
---
The audit log posts server events to a channel you choose, so moderators can see what happened and who did it.

### What it can record
Deleted and edited messages; channels, roles and threads being created, changed or deleted; members joining, leaving and changing; bans and unbans; emoji, invite and server changes; voice channel activity; and honeypot catches.

### Setting it up
- **In Discord:** run `/audit-logging` and choose a channel. Everything is logged from then on, and each change you make in the panel saves straight away.
- **On the dashboard:** open your server, then **Audit log** under Moderation. Turn on **Record server events**, choose the main channel, tick the events you want, or a whole group at once, and press **Save changes**.

### Different logs in different channels
Every log goes to the main channel until you say otherwise. Give a group, such as Messages or Members, a channel of its own, or a single event, such as Member joined. In Discord, press **Change** beside a group; on the dashboard, use the picker beside it.

Press **Send a test** to post a sample in every channel the log uses and see which ones it reached. If a channel is deleted, or the bot can no longer post there, its logs are lost until you choose another: they are never moved to the main channel, which more people may be able to read.

### Who did it
Posts name the person who made the change, and their reason, when the bot has the **View Audit Log** permission. Discord does not say who deleted a message when people delete their own, so those posts name only who wrote it.

### The buttons under a post
A post about a member has buttons for their details, cases, a warning, a timeout, or lifting a ban. They work only for people with the permission the command itself needs, and only they see the answer.

> **Tip:** Choose a channel only moderators can read, because the log quotes messages and names who did what.
