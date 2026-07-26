# Self-Hosting — Stream Your Library From Anywhere

Runs the player, the database and a Cloudflare Tunnel on your own machine.
The tunnel makes it reachable over HTTPS on your own domain **without opening
any ports on your router** — the connection is made outbound from your machine,
so your home IP is never exposed.

**Cost:** free. **You need:** a machine that stays on, Docker, and a domain on
Cloudflare (a cheap `.com` is fine; Cloudflare DNS itself is free).

---

## 1. Install Docker

- **macOS / Windows:** install Docker Desktop.
- **Linux:** `curl -fsSL https://get.docker.com | sh`

Verify: `docker compose version`

## 2. Get the code

```bash
git clone https://github.com/Aathan-Aweso/lossly-music.git
cd lossly-music
git checkout claude/lossless-music-streaming-gsmhht
```

## 3. Generate secrets

```bash
./setup.sh
```

This writes a `.env` with strong random values for `JWT_SECRET` and
`SESSION_SECRET`, and creates the `data/uploads` and `songs` folders.

Re-running it is safe — it preserves existing secrets rather than rotating
them. (Rotating `JWT_SECRET` logs everyone out and invalidates active streams.)

## 4. Create the Cloudflare Tunnel

1. Add your domain to Cloudflare (dashboard → **Add a site**, follow the
   nameserver steps) if it isn't already there.
2. Go to **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel**.
3. Choose **Cloudflared**, name it `lossly`, and **copy the token** it shows.
4. Add a **Public Hostname**:
   - **Subdomain:** `music` (giving you `music.aathan.in`)
   - **Domain:** `aathan.in`
   - **Service Type:** `HTTP`
   - **URL:** `app:5001`

   `app:5001` is the container name on the internal Docker network — not
   `localhost`, because cloudflared runs in its own container.

## 5. Fill in the last two values

Edit `.env`:

```
CLIENT_URL=https://music.aathan.in
TUNNEL_TOKEN=<the token you copied>
```

`CLIENT_URL` must match your public URL **exactly** — `https` not `http`, and
no trailing slash. A mismatch here is the most common cause of the player
loading but every API call failing with a CORS error.

## 6. Start it

```bash
docker compose up -d --build
```

First build takes a few minutes (it compiles the React client). Then:

```bash
docker compose ps       # all three services should be healthy
docker compose logs -f  # watch for problems
```

Your player is live at `https://music.aathan.in`.

Register an account through the web UI — the first account is yours.

---

## Adding your music

### Through the browser
Log in and use the upload page. Metadata (title, artist, album, cover art) is
read from the file's own tags. Good for a handful of tracks.

> **Cloudflare caps uploads at 100 MB per request on the Free and Pro plans.**
> That limit is enforced by Cloudflare before the request ever reaches your
> machine, so raising `MAX_FILE_SIZE` will not help — a long or hi-res 24/192
> track can exceed it and comes back as a `413`. This only affects *uploads*;
> streaming is a download and is unaffected, at any file size.
>
> Two ways around it, both bypassing Cloudflare entirely:
> - Bulk import (below) — reads from disk, never touches the network.
> - Upload while on the same machine via `http://localhost:5001`.

### Bulk import (recommended for a whole library)
Copy files into the `songs/` folder, then:

```bash
docker compose exec app npm run import -- /import
```

This reads embedded tags, extracts cover art, and registers every file. The
`songs/` folder is mounted read-only at `/import`, so your originals are never
modified. Supported: FLAC, WAV, M4A, MP3.

Your uploaded library lives in `data/uploads/` on the host — back up that
folder and you've backed up everything.

---

## Everyday commands

```bash
docker compose logs -f app        # tail the server log
docker compose restart app        # restart after a config change
docker compose down               # stop everything (library is kept)
docker compose up -d --build      # apply code changes
git pull && docker compose up -d --build   # update
```

Everything is `restart: unless-stopped`, so the stack comes back on its own
after a reboot, as long as Docker starts at boot (Docker Desktop: enable
*Start Docker Desktop when you log in*; Linux: `sudo systemctl enable docker`).

---

## Backing up

Two things matter:

```bash
# 1. Your audio files
cp -r data/uploads /path/to/backup/

# 2. The database (accounts, playlists, play counts)
docker compose exec -T mongo mongodump --archive --db=lossly-music > backup.archive
```

Restore the database with:

```bash
docker compose exec -T mongo mongorestore --archive < backup.archive
```

---

## Troubleshooting

**Player loads but nothing plays, console shows CORS errors**
`CLIENT_URL` in `.env` doesn't exactly match the URL in your address bar.
Fix it, then `docker compose up -d`.

**"Refusing to start: JWT_SECRET must be set"**
You skipped `./setup.sh`, or `.env` isn't in the same folder as
`docker-compose.yml`.

**Tunnel says "connection refused"**
The public hostname's URL must be `app:5001`, not `localhost:5001`.

**Uploads fail on large files**
If the file is under 100 MB, raise `MAX_FILE_SIZE` in `.env` (bytes) and
restart. If it's over 100 MB you're hitting Cloudflare's request cap, which
you cannot raise from this side — use bulk import instead (see above).

**Listening rooms don't sync between devices**
The rooms feature needs WebSockets. Cloudflare proxies these by default, but
if you've changed **Network** settings in the dashboard, confirm *WebSockets*
is still enabled.

**Everything works at home but not on mobile data**
Confirm you're using the `https://music.aathan.in` URL and not a LAN
address like `192.168.x.x`.

---

## Alternative: Tailscale (private, no domain needed)

If you only want *your own* devices to reach it and don't want to buy a domain:

```bash
tailscale up
tailscale serve 5001
```

Gives you a private `https://<machine>.tailXXXX.ts.net` URL that works on any
device signed into your Tailscale account. Skip steps 4–5 above and remove the
`cloudflared` service from `docker-compose.yml`.
