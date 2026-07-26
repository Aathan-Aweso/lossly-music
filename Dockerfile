# ── Stage 1: build the React client ───────────────────────────────────────────
FROM node:20-alpine AS client

WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci

COPY client/ ./
# react-scripts treats warnings as errors when CI is set; this build has
# pre-existing hook-dependency warnings that should not fail the image.
ENV CI=false
RUN npm run build

# ── Stage 2: server runtime ───────────────────────────────────────────────────
FROM node:20-alpine

# ffmpeg powers the transcoded Opus tiers for low-bandwidth mobile playback.
# Lossless streaming does not need it, but without it those tiers 500.
RUN apk add --no-cache ffmpeg

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server/ ./server/
COPY --from=client /app/client/build ./client/build

ENV NODE_ENV=production \
    PORT=5001 \
    HOST=0.0.0.0 \
    UPLOAD_DIR=/data/uploads

# Audio lives on a mounted volume so uploads survive redeploys. A host that
# gives the container an ephemeral filesystem will lose the library on restart.
VOLUME ["/data"]

EXPOSE 5001

CMD ["node", "server/server.js"]
