/**
 * TeraVortex web layer — one router, three adapters (node, Vercel, Netlify).
 *
 * route(ctx) -> { status, headers, body }
 *   body: string | Buffer | AsyncIterable<Buffer>
 *
 * Why a proxy instead of handing out the raw /share/streaming URL:
 * that URL is signed with the caller session's `browserid` cookie and a short
 * timestamp. Re-used from another browser/IP it answers
 * `{"errno":400141,"errmsg":"need verify"}`. Serving the playlist through this
 * server keeps the session, refreshes the signature and rewrites every segment
 * URL, so the player never sees a stale link.
 */

import {
  TeraboxClient,
  TeraboxError,
  humanSize,
  QUALITY_TYPES,
} from './terabox.js';

const SHARE_TTL_MS = 10 * 60 * 1000;

/** surl -> { client, at } */
const shareCache = new Map();

export const API_VERSION = '1.1.0';

const json = (status, data, extra = {}) => ({
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    ...extra,
  },
  body: `${JSON.stringify(data, null, 2)}\n`,
});

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(String(s || ''), 'base64url').toString('utf8');

export function encodeToken(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

export function decodeToken(token) {
  try {
    const obj = JSON.parse(Buffer.from(String(token), 'base64url').toString('utf8'));
    if (!obj || typeof obj !== 'object' || !obj.s) throw new Error('bad token');
    return obj;
  } catch {
    throw new TeraboxError(-1, 'invalid or missing stream token', 400);
  }
}

function truthy(v) {
  if (v === undefined || v === null) return false;
  return !['0', 'false', 'no', 'off', ''].includes(String(v).toLowerCase());
}

async function withClient(surl, fn) {
  const hit = shareCache.get(surl);
  if (hit && Date.now() - hit.at < SHARE_TTL_MS) {
    hit.at = Date.now();
    return fn(hit.client);
  }
  const client = new TeraboxClient({ delay: 0.6 });
  await client.loadShare(surl);
  shareCache.set(surl, { client, at: Date.now() });
  if (shareCache.size > 200) {
    const oldest = [...shareCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) shareCache.delete(oldest[0]);
  }
  return fn(client);
}

function withProxyLinks(result, origin) {
  if (!result || !result.success || !result.file) return result;
  const served = result.stream?.quality_served || result.stream?.quality_requested || 480;
  const token = encodeToken({
    s: result.query.surl,
    f: result.file.fs_id,
    q: served,
    n: result.file.name,
    r: result.query.canonical_url,
  });
  result.proxy = {
    playlist: `${origin}/api/playlist.m3u8?t=${token}`,
    download: `${origin}/api/download?t=${token}`,
    resolve: `${origin}/api/resolve?url=${encodeURIComponent(result.query.canonical_url)}`,
  };
  if (result.download_url) result.proxy.direct = result.download_url;
  result.stream = result.stream || {};
  result.stream.playlist_proxy = result.proxy.playlist;
  result.stream.download_proxy = result.proxy.download;
  if (Array.isArray(result.stream.segments)) {
    result.stream.segments_proxy = result.stream.segments.map(
      (u) => `${origin}/api/segment?u=${b64(u)}`,
    );
    // keep the payload small: full segment list stays on the proxy
    delete result.stream.segments;
  }
  if (Array.isArray(result.files)) {
    for (const f of result.files) delete f.stream_segments;
  }
  return result;
}

const ENDPOINTS = [
  {
    method: 'GET',
    path: '/api',
    description: 'This index: version, endpoints, supported domains.',
  },
  {
    method: 'GET',
    path: '/api/health',
    description: 'Liveness probe. Always cheap, never touches TeraBox.',
  },
  {
    method: 'POST',
    path: '/api/resolve',
    body: '{ "url": "<share link>", "quality": 480, "recursive": false, "dlink": true }',
    description: 'Resolve any share link to metadata, stream URL and direct URL when available.',
  },
  {
    method: 'GET',
    path: '/api/resolve?url=<share link>&quality=480',
    description: 'Same as POST, for quick curl testing.',
  },
  {
    method: 'GET',
    path: '/api/playlist.m3u8?t=<token>',
    description: 'Signed HLS playlist with every segment rewritten through /api/segment.',
  },
  {
    method: 'GET',
    path: '/api/segment?u=<base64url segment>',
    description: 'Byte proxy for one media segment (carries the right Referer).',
  },
  {
    method: 'GET',
    path: '/api/download?t=<token>',
    description: 'Streams the media as a file download. Full when the session can see the whole playlist.',
  },
];

async function resolveRequest(ctx) {
  let payload = {};
  if (ctx.method === 'POST') {
    const raw = typeof ctx.body === 'string' ? ctx.body : ctx.body ? String(ctx.body) : '';
    if (raw.trim()) {
      try {
        payload = JSON.parse(raw);
      } catch {
        return json(400, {
          status: 400,
          success: false,
          error: { errno: -1, message: 'body must be JSON: {"url": "..."}' },
        });
      }
    }
  } else {
    payload = ctx.query || {};
  }

  const link = payload.url || payload.link || payload.share_url;
  if (!link) {
    return json(400, {
      status: 400,
      success: false,
      error: { errno: -1, message: 'missing url: pass ?url= or {"url": "..."}' },
    });
  }

  const quality = Number(payload.quality || 480);
  if (!QUALITY_TYPES[quality]) {
    return json(400, {
      status: 400,
      success: false,
      error: { errno: -1, message: `quality must be one of ${Object.keys(QUALITY_TYPES).join(', ')}` },
    });
  }

  const client = new TeraboxClient({ delay: 0.35 });
  if (payload.cookie) client.jar.set('ndus', String(payload.cookie));

  let result;
  try {
    result = await client.fetchAll(link, {
      quality,
      wantDlink: payload.dlink === undefined ? true : truthy(payload.dlink),
      recursive: truthy(payload.recursive),
    });
  } catch (err) {
    const e = err instanceof TeraboxError ? err : new TeraboxError(-1, err.message, 502);
    return json(e.status, {
      status: e.status,
      success: false,
      error: { errno: e.errno, message: e.detail || e.message, reason: e.reason },
      query: { input: link },
    });
  }

  withProxyLinks(result, ctx.origin);
  return json(result.status || 200, result);
}

async function playlistRequest(ctx) {
  const desc = decodeToken(ctx.query.t);
  const quality = Number(desc.q) || 480;

  return withClient(desc.s, async (client) => {
    const st = await client.resolveStream({ fs_id: desc.f }, quality);
    if (!st.url) {
      return json(403, {
        status: 403,
        success: false,
        error: {
          errno: st.errno || 130,
          message: 'stream is not available for this file / quality',
          hint: 'anonymous sessions are served 480p and 360p only',
        },
      });
    }
    const res = await client.request('GET', st.url, { headers: { Referer: client.referer } });
    const text = await res.text();
    const out = text
      .split(/\r?\n/)
      .map((line) => {
        const l = line.trim();
        if (!l || l.startsWith('#')) return line;
        if (!l.startsWith('http')) return line;
        return `${ctx.origin}/api/segment?u=${b64(l)}&r=${b64(client.referer)}`;
      })
      .join('\n');
    return {
      status: 200,
      headers: {
        'content-type': 'application/vnd.apple.mpegurl; charset=utf-8',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      },
      body: out,
    };
  });
}

async function segmentRequest(ctx) {
  const target = unb64(ctx.query.u);
  if (!/^https?:\/\//.test(target)) {
    return json(400, { status: 400, success: false, error: { message: 'bad segment url' } });
  }
  const referer = ctx.query.r ? unb64(ctx.query.r) : 'https://www.terabox.com/';
  const client = new TeraboxClient({ delay: 0.2 });
  const res = await client.request('GET', target, { headers: { Referer: referer } });
  if (!res.ok) {
    return json(502, {
      status: 502,
      success: false,
      error: { message: `segment upstream ${res.status}` },
    });
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return {
    status: 200,
    headers: {
      'content-type': res.headers.get('content-type') || 'application/octet-stream',
      'content-length': String(buf.length),
      'cache-control': 'public, max-age=300',
      'access-control-allow-origin': '*',
    },
    body: buf,
  };
}

async function downloadRequest(ctx) {
  const desc = decodeToken(ctx.query.t);
  const quality = Number(desc.q) || 480;

  const plan = await withClient(desc.s, async (client) => {
    const st = await client.resolveStream({ fs_id: desc.f }, quality);
    if (!st.url) {
      throw new TeraboxError(st.errno || 130, 'no downloadable stream for this file', 403);
    }
    return { client, segments: st.segments, windowSeconds: st.window_seconds };
  });

  const name = String(desc.n || 'terabox_file').replace(/["\r\n]/g, '_');
  const ascii = name.replace(/[^\x20-\x7e]/g, '_');
  const segments = plan.segments;

  async function* body() {
    for (const seg of segments) {
      const res = await plan.client.request('GET', seg, {
        headers: { Referer: plan.client.referer },
      });
      if (!res.ok) continue;
      yield Buffer.from(await res.arrayBuffer());
    }
  }

  return {
    status: 200,
    headers: {
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'no-store',
      'x-window-seconds': String(plan.windowSeconds ?? ''),
      'access-control-allow-origin': '*',
    },
    body: body(),
  };
}

export async function route(ctx) {
  const method = String(ctx.method || 'GET').toUpperCase();
  const path = String(ctx.path || '/').replace(/\/+$/, '') || '/';

  if (method === 'OPTIONS') {
    return {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
        'access-control-max-age': '86400',
      },
      body: '',
    };
  }

  try {
    if (path === '/api' || path === '/api/index') {
      return json(200, {
        name: 'TeraVortex API',
        version: API_VERSION,
        status: 200,
        docs: `${ctx.origin}/#api`,
        disclaimer:
          'Educational use only. Resolve and download content you own or that is shared publicly with you.',
        endpoints: ENDPOINTS,
        quality: Object.keys(QUALITY_TYPES).map(Number),
        notes: [
          'Anonymous sessions receive 480p/360p streams and one ~30 s playlist window.',
          'A direct dlink needs a signed-in session (ndus cookie); /share/download is captcha-gated otherwise.',
          'All /share/streaming links are session-bound; use the /api/playlist.m3u8 proxy, not the raw URL.',
        ],
      });
    }

    if (path === '/api/health') {
      return json(200, {
        status: 200,
        ok: true,
        uptime_s: Math.round(process.uptime?.() ?? 0),
        cached_shares: shareCache.size,
        time: new Date().toISOString(),
      });
    }

    if (path === '/api/resolve') {
      if (!['GET', 'POST'].includes(method)) {
        return json(405, { status: 405, success: false, error: { message: 'use GET or POST' } });
      }
      return await resolveRequest(ctx);
    }

    if (path === '/api/playlist.m3u8' || path === '/api/playlist') {
      return await playlistRequest(ctx);
    }

    if (path === '/api/segment') {
      return await segmentRequest(ctx);
    }

    if (path === '/api/download') {
      return await downloadRequest(ctx);
    }

    if (path === '/api/formats') {
      return json(200, {
        status: 200,
        quality: Object.fromEntries(
          Object.entries(QUALITY_TYPES).map(([k, v]) => [k, { type: v, anonymous: Number(k) <= 480 }]),
        ),
        size: { note: 'bytes + human readable, base 1024' },
      });
    }

    return json(404, {
      status: 404,
      success: false,
      error: { message: `no such endpoint: ${path}`, see: `${ctx.origin}/api` },
    });
  } catch (err) {
    const e = err instanceof TeraboxError ? err : new TeraboxError(-1, err.message, 502);
    return json(e.status, {
      status: e.status,
      success: false,
      error: { errno: e.errno, message: e.detail || e.message, reason: e.reason },
    });
  }
}

export { humanSize };
