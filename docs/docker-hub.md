# Testify

A free, open-source Discord bot with a web dashboard: moderation, an economy and casino, levelling, music, tickets,
giveaways, games and community tools. Every command works as a slash command and with a prefix. MIT licensed.

- Website and docs: https://testify.lol
- Source code: https://github.com/Kkkermit/Testify
- Support server: https://discord.gg/xcMVwAVjSD

## Run it

The bot needs MongoDB and a Discord application. The repository's compose files run both:

```bash
git clone https://github.com/Kkkermit/Testify.git
cd Testify
cp .env.example .env    # then fill in DISCORD_TOKEN, DISCORD_CLIENT_ID and the rest
docker compose -f docker-compose.yml -f docker-compose.image.yml up -d
```

The setup guide, https://testify.lol/docs/setup, walks through creating the Discord application and every setting,
and the hosting guide, https://testify.lol/docs/docker, covers updating, the health check and hosting it elsewhere.

## Tags

- `latest`: the newest release
- `<version>`, such as `2.8.0`: one release, for pinning
- `sha-<commit>`: one build

Images are built for `linux/amd64` and `linux/arm64`. The arm64 image has not been tried on a real ARM machine yet. The
same image is published as `ghcr.io/kkkermit/testify`, which the compose files use by default; Docker Hub limits how often an anonymous user can
pull.
