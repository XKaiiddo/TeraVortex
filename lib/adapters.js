/**
 * Platform adapters. The router speaks a neutral shape; each host gets a thin
 * translation.
 */

import { route } from './app.js';

function originOf(headers, fallbackProto = 'http', fallbackHost = 'localhost') {
  const proto = headers['x-forwarded-proto'] || fallbackProto;
  const host = headers['x-forwarded-host'] || headers.host || fallbackHost;
  return `${String(proto).split(',')[0]}://${String(host).split(',')[0]}`;
}

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return '';
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function applyHeaders(res, headers) {
  for (const [k, v] of Object.entries(headers || {})) {
    if (v !== undefined && v !== null) res.setHeader(k, String(v));
  }
}

/** node:http / Vercel Node functions. */
export async function handleNode(req, res) {
  const url = new URL(req.url, originOf(req.headers));
  const path = url.pathname;
  const ctx = {
    method: req.method,
    path,
    query: Object.fromEntries(url.searchParams),
    headers: req.headers,
    body: await readBody(req),
    origin: originOf(req.headers),
  };

  let out;
  try {
    out = await route(ctx);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ status: 500, success: false, error: { message: err.message } }));
    return;
  }

  res.statusCode = out.status;
  applyHeaders(res, out.headers);

  const body = out.body;
  if (body === undefined || body === null) {
    res.end();
    return;
  }
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    res.end(body);
    return;
  }
  if (typeof body[Symbol.asyncIterator] === 'function') {
    try {
      for await (const chunk of body) res.write(chunk);
    } catch {
      /* client hung up or upstream died mid-stream: nothing left to say */
    }
    res.end();
    return;
  }
  res.end(String(body));
}

/** Netlify Functions v2 (web Request -> web Response). */
export async function handleWeb(request, { mount = '/.netlify/functions/api' } = {}) {
  const url = new URL(request.url);
  let path = url.pathname;
  if (mount && path.startsWith(mount)) path = `/api${path.slice(mount.length)}`;

  const out = await route({
    method: request.method,
    path,
    query: Object.fromEntries(url.searchParams),
    headers: Object.fromEntries(request.headers),
    body: request.method === 'POST' ? await request.text() : '',
    origin: url.origin,
  });

  const headers = new Headers();
  for (const [k, v] of Object.entries(out.headers || {})) {
    if (v !== undefined && v !== null) headers.set(k, String(v));
  }

  let payload = out.body ?? '';
  if (payload && typeof payload === 'object' && typeof payload[Symbol.asyncIterator] === 'function') {
    payload = ReadableStream.from(payload);
  }
  return new Response(payload, { status: out.status, headers });
}

/** Cloudflare-style fetch handler (also handy for tests). */
export async function handleFetch(request) {
  return handleWeb(request);
}
