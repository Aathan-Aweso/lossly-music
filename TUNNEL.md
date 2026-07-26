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

Your domain needs to be on Cloudflare first. Check whether it already is:

```bash
dig +short NS aathan.in
```

- **Returns `...ns.cloudflare.com`** → already on Cloudflare. Skip ahead to
  Option A below.
- **Returns your registrar's nameservers, or nothing** → add it: in the
  dashboard, open the **Domains** (older dashboards: **Websites**) section and
  use **Add a domain** / **Add a site**, then change the nameservers at your
  registrar to the two Cloudflare gives you. Propagation is usually under an
  hour. This is free and is *not* Zero Trust.

If you registered the domain through Cloudflare Registrar, it is already on
Cloudflare and there is nothing to add.

> Cloudflare moves this button around between dashboard redesigns. Rather than
> hunting for it, just run `cloudflared tunnel login` (Option A) — the browser
> page it opens lists every domain on your account. If `aathan.in` is there,
> this step was already done.

Then pick one of the two ways to create the tunnel. **They produce the same
result** — a tunnel serving `music.aathan.in` over HTTPS, at no cost.

### Option A — CLI (recommended: no Zero Trust signup, no card)

Cloudflare asks for a payment method when you activate Zero Trust, even on its
free tier. Creating the tunnel from the CLI skips that flow entirely.

```bash
# Install cloudflared:
#   macOS:  brew install cloudflared
#   Linux:  see https://pkg.cloudflare.com  (or use the .deb/.rpm release)

cloudflared tunnel login          # opens a browser; pick aathan.in
cloudflared tunnel create lossly  # prints a UUID and writes <UUID>.json
cloudflared tunnel route dns lossly music.aathan.in
```

Copy the credentials into the repo so the container can read them:

```bash
cp ~/.cloudflared/<UUID>.json cloudflared/
cp cloudflared/config.example.yml cloudflared/config.yml
```

Edit `cloudflared/config.yml` and replace both `PASTE-YOUR-TUNNEL-UUID-HERE`
placeholders with your UUID. Then start with the `cli` profile:

```bash
docker compose --profile cli up -d --build
```

> `cloudflared/config.yml`, `*.json` and `cert.pem` are gitignored — those are
> credentials for your domain. Never commit them.

### Option B — Dashboard (needs Zero Trust activation)

If you'd rather click through a UI and don't mind putting a card on file:

1. **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel**.
2. Choose **Cloudflared**, name it `lossly`, **copy the token**.
3. Add a **Public Hostname**: subdomain `music`, domain `aathan.in`,
   type `HTTP`, URL `app:5001`.
4. Put the token in `.env` as `TUNNEL_TOKEN=...`, then:

```bash
docker compose --profile token up -d --build
```

In both options the origin is `app:5001` — the container name on the internal
Docker network, **not** `localhost`, which from inside the cloudflared
container would refer to cloudflared itself.

## 5. Check CLIENT_URL

`setup.sh` already wrote `CLIENT_URL=https://music.aathan.in` into `.env`. It
must match your public URL **exactly** — `https` not `http`, no trailing slash.
A mismatch is the most common cause of the player loading while every API call
fails with a CORS error.

## 6. Verify it's up

First build takes a few minutes (it compiles the React client). Then:

```bash
docker compose ps       # mongo, app and the tunnel should all be up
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
docker compose --profile cli down # stop everything (library is kept)
docker compose --profile cli up -d --build          # apply code changes
git pull && docker compose --profile cli up -d --build  # update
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
Fix it, then `docker compose --profile cli up -d`.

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
