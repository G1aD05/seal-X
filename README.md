# Seal

This repo is split in two so the games don't eat the server's bandwidth:

| Folder | What it is | Where it goes |
| --- | --- | --- |
| `server/` | Node/Express backend: accounts, chat, API, plus the small app shell (HTML/CSS/JS in `server/public/`) | Render (or any Node host) |
| `static/` | The games (`1/`), tools (`tools/`) and thumbnails (`gameIcons/`), about 2.8 GB | A static host with plenty of bandwidth |

The two are joined by one setting. With `STATIC_BASE_URL` set on the server,
requests for `/1/*`, `/tools/*` and `/gameIcons/*` are redirected to the static
host. Game URLs already saved in your database keep working.

## Deploy

**Static site.** Publish the `static/` folder on your static host. For
Cloudflare Workers (25 MiB per-file limit) use `deploy/`: `cd deploy && npm install
&& npm run deploy` splits the oversized files and serves them reassembled. See
`deploy/README.md`. For other hosts see `static/README.md` for limits.

**Server on Render.** Same steps as `server/README.md`, with these changes:

- **Root Directory:** `server`
- **Build Filters** (Settings, Build & Deploy): add `static/**` as an ignored
  path so changing a game doesn't redeploy the server.
- **Environment:** add `STATIC_BASE_URL` = your static site's address, with no
  trailing slash, e.g. `https://seal-static.example.com`

## Server swapping (backup servers)

The site can run on more than one server and move over to a backup when the main
one can't be reached.

- **Pages and the API.** `server/worker/wrangler.toml` has `ORIGIN` (the main server)
  and `FALLBACK_ORIGINS` (backups, comma separated, no trailing slash). The Worker
  tries them in order. A server counts as down when the connection fails, it doesn't
  start answering within 8 seconds, or it returns Render's HTML 502/503/504 page.
  The request is retried on the next server, and the failed one is skipped for 30
  seconds so other requests don't wait on it. A server answering with the app's own
  JSON error (maintenance mode, bad password...) is never treated as down. The
  `X-Seal-Server` response header says which one answered (1 = `ORIGIN`).
  Requests that change data (POST/PUT/PATCH/DELETE) are only moved after a real
  connection error or a 502/503, never after a timeout, so nothing gets done twice.
  The keep-alive cron pings every server, so a sleeping backup is already awake when needed.
- **ScreenLink.** `server/public/screenlink.js` has a `SCREENLINK_SERVERS` list. After two
  failed connection attempts in a row it switches to the next server and keeps retrying there.
  `npm run deploy` in `server/worker` rebuilds `dist/` from `public/`, so edit the `public/` copy.

**Every server must share the same `MONGODB_URI` and `SESSION_SECRET`.** Without that,
a backup starts from an empty database and nobody is signed in on it. Uploaded files
need shared storage (the `S3_*` variables in `server/README.md`) for the same reason.
ScreenLink sessions live in memory on each server, so after a swap the host just gets a
new session.

## Local development

```bash
cd server
npm install
npm start
```

With `STATIC_BASE_URL` unset, the server serves `../static` itself, so
everything works at `http://localhost:3000` as before.

## What changes when games are on another host

- Cross-device save sync for games stops working. The site's cookie,
  localStorage and IndexedDB sync works because games share the site's origin;
  on another host the browser keeps each game's saves per device instead
  (saves still work on that device). Accounts, chat and the rest of the site
  are unaffected.
- The admin panel's game/tool/thumbnail zip upload is turned off (see
  `static/README.md` for how to add games instead).
