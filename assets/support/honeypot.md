---
id: honeypot
title: The honeypot, a trap for spam bots
topic: moderation
keywords: honeypot, honey pot, trap, trap channel, bait channel, spam bot, spambots, scam, hacked account, compromised account, free nitro, removed for posting
questions: How do I catch spam bots? | What is a honeypot channel? | Why was I removed for posting in a channel? | How do I stop hacked accounts spamming?
commands: honeypot
related: raid-protection, bans, moderation-cases, audit-log
---
A honeypot is a channel nobody should post in. Spam bots and hacked accounts post in every channel they can see, so whoever posts there is removed at once and their recent messages are deleted across the server.

### What happens to somebody it catches
1. {bot} sends them a message saying why, with an invite back that works once and lasts {fact:honeypot.inviteLasts}.
2. They are banned, which deletes their recent messages, and unbanned straight away.
3. It is recorded as a softban you can look up with `/case`. If the audit log has **Honeypot catch** turned on, it posts the whole thing there once, instead of the ban, the unban and each deletion.

Bots, webhooks, the server's owner and staff with the permission you choose are left alone.

### Setting it up
Make a new channel that everybody can see and post in. Then run `/honeypot`, which needs Manage Server and Ban Members, or open your server on the dashboard and pick **Honeypot** under Moderation. Choose the channel, then turn it on, and {bot} posts a warning there.

A channel your members already use is refused, because everybody who talks there would be removed. If another feature, such as counting, is pointed at the trap later, nobody is removed until one of them is moved, and `/honeypot` says so. {bot} needs **Ban Members**, **Create Invite** to send a way back, and a role above the members it should remove.

### If you were removed
Use the invite {bot} sent you. If you did not post in that channel, somebody else is probably using your account: change your Discord password, then open **User Settings → Authorised Apps** and remove anything you do not know. If your messages are closed to server members, ask somebody in the server for a new invite.
