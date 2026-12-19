# syntax=docker/dockerfile:1

# Testify — the bot, and the dashboard it serves from the same process.
# Build:  docker build -t testify .
# Run:    docker compose up -d      (see docker-compose.yml and docs/hosting.md)
# Or skip the build: every release is published as ghcr.io/kkkermit/testify for amd64 and arm64.

ARG NODE_VERSION=24-bookworm-slim

# ── Build ───────────────────────────────────────────────────────────────────────
# Everything this stage hands on is JavaScript and CSS, so it runs on the builder's own platform even for an arm64 image.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION} AS build
WORKDIR /app

# `prepare` runs husky, which needs a .git this context does not carry — and an install
# script is not something a build should run unreviewed. `build:shared` is invoked below.
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY dashboard/package.json ./dashboard/
RUN npm ci --ignore-scripts

COPY tsconfig.json tsup.config.ts ./
COPY scripts ./scripts
COPY assets ./assets
COPY src ./src
COPY shared ./shared
# COPY merges rather than replaces, which this depends on: the install above puts React 19 in
# dashboard/node_modules while the root holds 18, and losing it would build a page that cannot mount.
COPY dashboard ./dashboard
# The website's docs are read from these at build time, so the page describes the code it ships with.
COPY README.md .env.example ./
COPY docs ./docs

# shared first: both the bot and the SPA import it, and tsx reads its built dist rather than its source.
RUN npm run build:shared && npm run build:bot && npm run build:dashboard

# ── yt-dlp ─────────────────────────────────────────────────────────────────────
# Downloaded rather than installed from apt, whose build is far too old to track YouTube, and in a stage of its own so
# curl never reaches the image. The newest release is named once, so the binary and the checksums come from the same
# one, and a binary that does not match the SHA-256 that release publishes fails the build.
FROM --platform=$BUILDPLATFORM debian:bookworm-slim AS ytdlp
ARG TARGETARCH
RUN apt-get update \
	&& apt-get install --no-install-recommends -y ca-certificates curl \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /ytdlp
RUN case "${TARGETARCH:-amd64}" in \
		amd64) ytdlp=yt-dlp_linux ;; \
		arm64) ytdlp=yt-dlp_linux_aarch64 ;; \
		*) echo "yt-dlp publishes no build for ${TARGETARCH}" >&2; exit 1 ;; \
	esac \
	&& latest=$(curl -fsSL --retry 3 -o /dev/null -w '%{url_effective}' https://github.com/yt-dlp/yt-dlp/releases/latest) \
	&& release="https://github.com/yt-dlp/yt-dlp/releases/download/${latest##*/}" \
	&& curl -fsSL --retry 3 -o "${ytdlp}" "${release}/${ytdlp}" \
	&& curl -fsSL --retry 3 -o SHA2-256SUMS "${release}/SHA2-256SUMS" \
	&& grep -E "^[0-9a-f]{64}  ${ytdlp}\$" SHA2-256SUMS | sha256sum --check --strict - \
	&& install -m 0755 "${ytdlp}" /ytdlp/yt-dlp

# ── Runtime ─────────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Two things the OS has to provide, and yt-dlp from the stage above:
#   fonts — the cards bring their own Latin and Cyrillic in assets/fonts, and fall back to these for anything else:
#     DejaVu for symbols, Noto Color Emoji for emoji, and WenQuanYi Zen Hei for Chinese, Japanese and Korean names.
#   ffmpeg — only for sources that are not already Opus; most tracks are passed through untouched.
# The optional npm packages cannot provide either binary here: the installs below run with --ignore-scripts.
RUN apt-get update \
	&& apt-get install --no-install-recommends -y fonts-dejavu-core fonts-noto-color-emoji fonts-wqy-zenhei ffmpeg ca-certificates \
	&& rm -rf /var/lib/apt/lists/*
COPY --from=ytdlp /ytdlp/yt-dlp /usr/local/bin/yt-dlp
# Run once here, under the image's own architecture, so a binary that cannot start fails the build, not the first /play.
RUN /usr/local/bin/yt-dlp --version

# The dashboard workspace is build-time only: at runtime the API serves its compiled assets as
# static files, so its React tree never has to be installed.
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY dashboard/package.json ./dashboard/
# TypeScript is removed by hand: the dashboard's i18next names it as an optional peer, which makes npm install it with
# the production packages although the dashboard is not installed here and nothing at runtime reads it.
RUN npm ci --omit=dev --ignore-scripts --workspace @testify/shared --include-workspace-root \
	&& rm -rf node_modules/typescript \
	&& npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/shared/dist ./shared/dist
COPY --from=build /app/dashboard/dist ./dashboard/dist
# A copy's testify.config.json, when its repository carries one, since a host building this file (Railway, say) has
# nowhere else to put it. The bracket makes it optional; the legacy builder refuses a pattern that is the only source.
COPY package.json testify.config.jso[n] ./

# `dist/api` resolves the SPA at ../../dashboard/dist, so the two must keep this layout.
USER node
EXPOSE 3000
# Asks the bot's own /api/health from inside the container; the start period covers connecting to Discord.
HEALTHCHECK --interval=30s --timeout=10s --start-period=2m --retries=3 CMD ["node", "dist/healthcheck.js"]
CMD ["node", "dist/index.js"]
