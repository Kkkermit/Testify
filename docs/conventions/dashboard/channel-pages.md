# A channel's page shows its posts as Discord draws them

- **A post is edited where it is shown.** The welcome, goodbye and birthday blocks on a channel page draw the post
  with `DiscordPreview` and open `MessageEditor` beside it, writing through the feature's own update hook. Level-ups
  have no template, so their block says what they do rather than drawing a message.
- **The places query sits under the overview's key**, so every write that already refreshes the overview refreshes
  the Channels page and every channel's page with it.
