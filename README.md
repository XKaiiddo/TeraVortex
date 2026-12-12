# TeraVortex

<p align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="TeraVortex" />
</p>

<p align="center">
  Resolve <b>any TeraBox share link</b> into clean JSON — author, file name, size,
  duration, thumbnails, a playable <b>HLS stream</b>, and a direct download URL when
  the session is allowed one.
</p>

<p align="center">
  <a href="https://github.com/XKaiiddo/TeraVortex/stargazers"><img alt="stars" src="https://img.shields.io/github/stars/XKaiiddo/TeraVortex?style=flat-square" /></a>
  <a href="https://github.com/XKaiiddo/TeraVortex/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" /></a>
  <img alt="node" src="https://img.shields.io/badge/node-%3E%3D18.17-339933?style=flat-square" />
  <img alt="deps" src="https://img.shields.io/badge/runtime%20deps-0-success?style=flat-square" />
  <img alt="ui" src="https://img.shields.io/badge/UI-DaisyUI%20%2B%20Lexend-6419e6?style=flat-square" />
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="#-api">API</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-deploy">Deploy</a> ·
  <a href="#-disclaimer">Disclaimer</a>
</p>

---

## ⚠️ Read this first — disclaimer

> **TeraVortex is built for education, research and interoperability testing.**
>
> It exists to study how a public file-sharing front end signs and serves its own
> streams, and to demonstrate a clean API design around that surface. **Use it only
> on shares you own, or that were shared with you publicly on purpose.**
>
> Do **not** use this project to:
> - redistribute copyrighted material you do not own,
> - bypass paywalls, private shares, or access controls,
> - scrape or hammer a provider's infrastructure.
>
> There is **no warranty** of any kind. You are responsible for what you resolve,
> stream or download. TeraVortex is **not affiliated with, endorsed by, or connected
> to** TeraBox, Flextech, or any mirror domain. All trademarks belong to their
> owners. If you are a rights holder and want a feature removed, open an issue.

---

## ✨ What you get

| | Feature |
|---|---|
| 🔗 | **Every known mirror** — `terabox.com`, `.app`, `.net`, `.fun`, `.space`, `1024tera.com`, `1024terabox.com`, `teraboxshare.com`, `teraboxurl.com`, `teraboxlink.com`, `terasharelink.com`, `dumbox.com`, `4funbox.com`, `mirrobox.com`, `freeterabox.com` + more |
| 🧾 | **Full metadata** — author, avatar, country, share age, name, MD5, size, duration, resolution, 4 thumbnails |
| 📁 | **Files *and* folders** — single-file shares read from page state; folder shares page through `/share/list`, optionally recursive |
| 🎬 | **Working HLS stream** — re-signed and rewritten server-side, so it never dies with `400141` |
| ⬇️ | **Download endpoint** — streams media to the browser with `Content-Disposition: attachment` |
| 🔑 | **Signed-in unlock** — pass an `ndus` cookie for the real `dlink` and 720p/1080p/4K |
| 🧪 | **26 offline tests**, zero network |
| 📦 | **Zero runtime dependencies** — plain Node, `fetch` + `node:crypto` |
| 🎨 | **DaisyUI + Lexend + Lucide** landing page with live player and API docs |
| ☁️ | **Deploy anywhere** — local, Docker, Vercel, Netlify, Render, Fly, Railway |

---

## 🚀 Quick start

Requires **Node 18.17+** (Node 20/22/24 recommended). No `npm install` needed — the
app has no runtime dependencies.

```bash
git clone https://github.com/XKaiiddo/TeraVortex.git
cd TeraVortex
npm start
```

You get:

```
  TeraVortex is live
  local    -> http://localhost:3000
  api      -> http://localhost:3000/api
  docs     -> http://localhost:3000/#api
```

Open <http://localhost:3000>, paste a share link, hit **Resolve**.

Change the port:

```bash
PORT=8080 npm start
```

### Docker

```bash
docker build -t teravortex .
docker run -p 3000:3000 teravortex
```

### First API call

```bash
curl -s http://localhost:3000/api/resolve \
  --get --data-urlencode "url=https://terabox.com/s/1CSGgK4fZaKbblLziT5qQeA" | jq
```

---

## 🔗 Supported links

All of these resolve to the same share:

```text
https://terabox.com/s/1CSGgK4fZaKbblLziT5qQeA
https://www.terabox.app/s/1CSGgK4fZaKbblLziT5qQeA
https://teraboxshare.com/s/17d6Jn9ZRvofVTO_aZKZNBQ
https://teraboxurl.com/s/1CSGgK4fZaKbblLziT5qQeA
https://teraboxlink.com/s/1CSGgK4fZaKbblLziT5qQeA
https://1024terabox.com/s/1kOF10AKn0fgbtZd4vtWl5w
https://1024tera.com/s/18aRB32lGhE06AwT3x4W6aA
https://www.terabox.com/sharing/link?surl=CSGgK4fZaKbblLziT5qQeA
https://www.1024tera.com/wap/share/filelist?surl=abc123XYZ
1CSGgK4fZaKbblLziT5qQeA            # bare token
```

| Input form | Parsed? |
|---|---|
| `/s/<token>` on any known domain | ✅ |
| `?surl=<token>` / `?shorturl=` / `?s=` | ✅ |
| `/sharing/link?surl=`, `/wap/share/filelist?surl=` | ✅ |
| bare token, with or without the leading `1` | ✅ |
| folder shares (multi-file) | ✅ lists the whole folder |
| deleted / expired share | `404` + `errno 460030` |

> The `/s/` token normally carries a leading `1`; TeraVortex tries **both** forms and
> keeps whichever the backend accepts. That single check is what turns a
> `460030 "dragdrop"` into a working resolver.

---

## 🧠 How it works

No HTML scraping, no guessing. The flow is replayed from the live share bundle
(`fe-v5-web-share`) and verified against the API:

| Step | Call | Notes |
|---|---|---|
| metadata | SSR `window.__INITIAL_STATE__.pinia.share.shareInfo` | `/api/shorturlinfo` is **dead** — it answers `460030 "dragdrop"` |
| jsToken | `fn("<192 hex>")` in the page | needed by `/share/streaming` and `/share/mediameta` |
| folder list | `GET /share/list?shorturl=1<surl>&dir=/&root=1&page=1&num=100` | single-file shares skip it |
| video meta | `GET /share/mediameta?uk=&shareid=&fid=&timestamp=&jsToken=` | duration, width, height, real MD5 |
| stream | `GET /share/streaming?...&sign=<HMAC>` | `sign = HMAC-SHA1(key, "0"+"dubox"+browserid+timestamp)` |
| direct link | `GET /share/download?shareid=&sign=<ssr>&fid_list=[...]` | returns `dlink` (gated, see below) |

### Why the raw stream URL breaks (`400141 need verify`)

`/share/streaming` URLs are **bound to the session** that requested them: the
signature is `HMAC-SHA1(browserid + timestamp)`, and the backend expects the
matching `browserid` cookie plus a fresh timestamp. Copy that URL into another
browser, a different IP, or a later minute and the backend can answer:

```json
{ "errno": 400141, "errmsg": "need verify" }
```

TeraVortex fixes this by **never handing out a raw streaming URL**. It mints its own
token and serves:

- `GET /api/playlist.m3u8?t=<token>` — resolves a fresh signed URL, fetches the
  playlist, and rewrites **every segment** to `/api/segment?u=…`
- `GET /api/segment?u=…` — streams the bytes with the correct `Referer`
- `GET /api/download?t=<token>` — pipes the media as an attachment

Same thing for 720p: if the requested quality answers `errno 130`, the resolver
falls back to 480p, then 360p, and reports `stream.quality_served`.

---

## 📡 API

Base URL: `http://localhost:3000` locally, or your deployment origin.

| Method | Endpoint | Returns |
|---|---|---|
| `GET` | `/api` | endpoint index, version, notes |
| `GET` | `/api/health` | liveness, uptime, cache size |
| `POST` | `/api/resolve` | full resolution JSON |
| `GET` | `/api/resolve?url=…&quality=480` | same, for curl |
| `GET` | `/api/playlist.m3u8?t=…` | HLS playlist, segments rewritten |
| `GET` | `/api/segment?u=…` | one media segment (bytes) |
| `GET` | `/api/download?t=…` | attachment stream |
| `GET` | `/api/formats` | quality map + anonymous limits |

CORS is open (`Access-Control-Allow-Origin: *`), and `OPTIONS` is answered.

### `POST /api/resolve`

```json
{
  "url": "https://terabox.com/s/1CSGgK4fZaKbblLziT5qQeA",
  "quality": 480,
  "recursive": false,
  "dlink": true,
  "cookie": "optional ndus value"
}
```

```bash
curl -s https://your-app.vercel.app/api/resolve \
  -H 'content-type: application/json' \
  -d '{"url":"https://terabox.com/s/1CSGg…","quality":480}' | jq .file.name
```

### Response

```json
{
  "status": 200,
  "success": true,
  "query":  { "input": "...", "canonical_url": "...", "surl": "...", "share_id": "..." },
  "share":  {
    "share_id": "5111823362", "uk": "4399669646871",
    "author": { "username": "CR***T", "uk": "4399669646871", "avatar": "..." },
    "country": "IN", "region": "jp",
    "created_at": "2026-01-04T10:08:00Z", "expires_in_days": 0,
    "files_total": 1, "total_size": 732854110, "total_size_human": "698.9 MB"
  },
  "file": {
    "name": "getnewlink.com UUAIVT18.mp4",
    "path": "/2026-01-04 18-08/getnewlink.com UUAIVT18.mp4",
    "fs_id": "337115912380753", "is_dir": false,
    "size": 732854110, "size_human": "698.9 MB",
    "md5": "71e41c6d7e91fbf6932c787846c1de08",
    "category": 1, "category_name": "video",
    "created_at": "...", "modified_at": "...",
    "duration": 3483, "duration_hms": "58:03",
    "width": 1280, "height": 720,
    "thumbnail": "https://data.terabox.com/thumbnail/...",
    "thumbnails": { "icon": "...", "url1": "...", "url2": "...", "url3": "..." },
    "stream_url": "https://www.terabox.com/share/streaming?...",
    "stream_quality": 480,
    "download_url": null
  },
  "files": [],
  "play_url": "https://www.terabox.com/share/streaming?...",
  "stream": {
    "quality_requested": 480,
    "quality_served": 480,
    "playlist_url": "https://www.terabox.com/share/streaming?...",
    "playlist_proxy": "https://your-app/api/playlist.m3u8?t=...",
    "download_proxy": "https://your-app/api/download?t=...",
    "window_seconds": 30,
    "segment_count": 3,
    "ended": true,
    "anonymous_preview": true
  },
  "proxy": {
    "playlist": "https://your-app/api/playlist.m3u8?t=...",
    "download": "https://your-app/api/download?t=...",
    "resolve": "https://your-app/api/resolve?url=..."
  },
  "download_url": null,
  "download_error": { "errno": 400310, "errmsg": "need verify_v2", "status": 403, "reason": "captcha verification required (verify_v2)" },
  "verify_required": true,
  "dlink_attempts": [ { "host": "https://www.terabox.com", "errno": 400310 } ],
  "captcha": { "image_url": "https://terabox.com/genimage?...", "vcode_str": "..." },
  "server_time": "...",
  "elapsed_ms": 4154
}
```

### Status codes

| `status` | Meaning | Typical `errno` |
|---|---|---|
| `200` | resolved | `0` |
| `400` | bad link / bad quality / bad token | — |
| `403` | gated (captcha, quality, permission) | `400310`, `400141`, `130`, `118` |
| `404` | share deleted, expired or unknown | `460030`, `105`, `140` |
| `502` | upstream/network failure | `-1` |

### Playing the stream

```html
<script src="https://cdn.jsdelivr.net/npm/hls.js@1"></script>
<video id="v" controls playsinline></video>
<script>
  const { proxy } = await fetch('/api/resolve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: shareLink })
  }).then(r => r.json());

  const v = document.getElementById('v');
  if (Hls.isSupported()) {
    new Hls().loadSource(proxy.playlist);
    // attachMedia then play
  } else {
    v.src = proxy.playlist; // Safari plays HLS natively
  }
</script>
```

---

## 🚧 Limits you should know about

These are backend facts, not bugs. They are reported honestly in the JSON.

| Gate | What happens | Fix |
|---|---|---|
| **Direct `dlink`** | `/share/download` answers `errno 400310 "need verify_v2"` — a captcha iframe gate | Pass a signed-in `ndus` cookie |
| **720p / 1080p / 4K** | `M3U8_AUTO_*` answers `errno 130` for anonymous sessions | Signed-in cookie |
| **Playlist window** | Anonymous sessions get **one ~30 s window** (`#EXT-X-ENDLIST` after 2–4 segments) | Short clips download whole; long videos need a cookie |
| **`/api/shorturlinfo`** | Dead endpoint, answers `460030 "dragdrop"` | Not used — SSR state is read instead |
| **Serverless `/api/download`** | Vercel/Netlify cap function runtime (10–60 s) | Self-host or Docker for full-length downloads |

### Unlocking the direct link

```bash
# local CLI (see the companion Python resolver) or:
curl -s http://localhost:3000/api/resolve \
  -H 'content-type: application/json' \
  -d '{"url":"https://terabox.com/s/…","cookie":"<ndus value>"}' | jq .download_url
```

With a valid `ndus`, `/share/download` returns a real `dlink`, `--download` fetches
the original file byte-for-byte, and 720p+ becomes available.

---

## 🗂 Project structure

```text
TeraVortex/
├── public/                    # DaisyUI + Lexend + Lucide landing page
│   ├── index.html             # hero, player, API docs, disclaimer
│   ├── app.js                 # resolver UI, HLS player, tabs, toasts
│   └── favicon.svg
├── lib/
│   ├── terabox.js             # core resolver (link parsing, SSR, HMAC, streams)
│   ├── app.js                 # platform-neutral router + stream proxy
│   └── adapters.js            # node / Vercel / Netlify translation layer
├── api/
│   ├── index.js               # Vercel: /api
│   └── [...path].js           # Vercel: /api/*
├── netlify/functions/api.mjs  # Netlify Functions v2 handler
├── tests/terabox.test.js      # 26 offline tests (node --test)
├── server.js                  # local zero-dependency server
├── vercel.json · netlify.toml · Dockerfile
└── README.md
```

---

## ☁️ Deploy

### Vercel

```bash
npm i -g vercel
vercel deploy --prod
```

`vercel.json` is committed: `outputDirectory: "public"`, function budget 60 s.
No build command, no framework preset.

### Netlify

```bash
npm i -g netlify-cli
netlify deploy --prod
```

`netlify.toml` is committed: `publish = "public"`, `functions = "netlify/functions"`,
and `/api/*` is rewritten to the function.

### Render / Fly / Railway / VPS

Use the included `Dockerfile`:

```bash
docker build -t teravortex .
docker run -d -p 3000:3000 --name teravortex teravortex
```

The server reads `PORT` from the environment (Render, Railway and Fly inject it) and
binds `0.0.0.0`.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | bind address |
| `HTTPS_PROXY` / `HTTP_PROXY` | — | route upstream traffic through a proxy |
| `NDUS` | — | optional signed-in cookie (see `.env.example`) |

---

## 🧪 Tests

```bash
npm test
```

```text
ℹ tests 26
ℹ pass 26
ℹ fail 0
```

Offline, no network. Covers link parsing for every domain and query form, size /
duration formatting, the HMAC-SHA1 sign vector taken from the live bundle, SSR state
and jsToken parsing, file normalisation, folder listing, the whole JSON assembly with
the network layer stubbed, stream-token round-trips, and the router (`/api`,
`/api/health`, 404, CORS preflight).

---

## 🛠 Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `400141 need verify` | raw streaming URL reused outside its session | use `proxy.playlist`, never `stream_url` |
| `400310 need verify_v2` | `/share/download` captcha gate | pass an `ndus` cookie |
| `errno 130` on 720p | quality not available anonymously | falls back to 480p automatically |
| `460030` / `dragdrop` | share deleted, expired or never existed | confirm the link in a browser |
| only ~30 s of video | anonymous playlist window | expected; cookie unlocks the rest |
| page loads unstyled | CDN blocked on your network | DaisyUI/Tailwind/Lexend/hls are loaded from jsDelivr — allow it, or self-host |
| `EADDRINUSE` | port already taken | `PORT=8080 npm start` |

---

## 🤝 Contributing

1. Fork, branch, make the change.
2. `npm test` must stay green.
3. Keep the JSON contract stable — add fields, never silently rename them.
4. Never commit cookies, tokens or `data/jars/*`.

---

## 📄 License

[MIT](LICENSE) © [XKaiiddo](https://github.com/XKaiiddo)

---

<p align="center">
  <sub>Built with Node, DaisyUI, Lexend and a healthy respect for other people's servers.</sub><br />
  <sub>⭐ Star the repo if it saved you an afternoon.</sub>
</p>
