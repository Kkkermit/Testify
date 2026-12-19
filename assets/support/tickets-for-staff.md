---
id: tickets-for-staff
title: Handling tickets as staff
topic: setup
keywords: claim ticket, close ticket, lock ticket, add member to ticket, transcript, ticket buttons, staff role, handle tickets
questions: How do I close a ticket? | How do I claim a ticket? | How do I add someone to a ticket?
commands: ticket
related: tickets
---
Every ticket channel starts with a message holding the controls.

- **Claim** marks the ticket as yours, so other staff know it is handled.
- **Lock** stops the member writing, and **Unlock** lets them write again.
- **Members** adds or removes another member from the ticket.
- **Close** posts a transcript to the transcripts channel and deletes the ticket after {fact:ticket.closeDelay}.

Only the staff role can claim, lock or add members. The member who opened the ticket can close it too.

> **Tip:** A member can have one ticket open at a time, so they are asked to close it before opening another.

### On the dashboard
Open your server, then **Tickets** under Moderation. Every open ticket is listed, oldest first, with who opened and who claimed it. **Close** files the transcript and deletes the channel, like the button, and asks for the staff role.

Closed tickets are listed below, newest first, for {fact:ticket.transcriptKeep}. Each opens its transcript, read from its post in the transcripts channel, so you see only the ones in a channel you can see. **Delete transcript** deletes that post in Discord too, and asks for Manage Messages in that channel.
