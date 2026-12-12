/**
 * Offline suite. No network.
 *   npm test        (node --test tests/)
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseLink,
  surlCandidates,
  canonicalUrl,
  humanSize,
  hms,
  iso,
  hmacSign,
  parseInitialState,
  parseJsToken,
  TeraboxClient,
  TeraboxError,
  QUALITY_TYPES,
} from '../lib/terabox.js';

import { encodeToken, decodeToken, route } from '../lib/app.js';

const HEX = 'A'.repeat(192);

const STATE_HTML = `<html><body><script>
window.__INITIAL_STATE__ = {"pinia":{"share":{"shareInfo":{"errno":0,
"shareid":5111823362,"uk":"4399669646871","username":"CR***T","surl":"CSGgK4fZaKbblLziT5qQeA",
"ctime":1767521280,"expireDays":0,"filesTotal":1,"country":"IN","region_name":"jp",
"head_url":"https://x/avatar.png","sign":"074474361ac812073b4401b5668c313774adf2c3",
"timestamp":1797090177,"fileInfo":{"category":"1","dlink":"","fs_id":"337115912380753",
"isdir":"0","md5":"71e41c6d7e91fbf6932c787846c1de08","server_ctime":"1680868966",
"server_mtime":"1767521280","server_filename":"getnewlink.com UUAIVT18.mp4",
"size":"732854110","duration":"3483","width":1280,"height":720,
"thumbs":{"url1":"https://data.terabox.com/thumbnail/71e4","icon":"https://data.terabox.com/icon/71e4"}}}}}};
window.jsToken = a;
</script>
<script src="https://s5.teraboxcdn.com/x?fn%28%22${HEX}%22%29"></script>
</body></html>`;

// ---------------------------------------------------------------------------
// link parsing
// ---------------------------------------------------------------------------

test('parseLink: every mirror domain and /s/ path', () => {
  const cases = {
    'https://teraboxurl.com/s/1CSGgK4fZaKbblLziT5qQeA': '1CSGgK4fZaKbblLziT5qQeA',
    'https://teraboxshare.com/s/17d6Jn9ZRvofVTO_aZKZNBQ': '17d6Jn9ZRvofVTO_aZKZNBQ',
    'https://1024terabox.com/s/1kOF10AKn0fgbtZd4vtWl5w': '1kOF10AKn0fgbtZd4vtWl5w',
    'https://www.1024tera.com/s/18aRB32lGhE06AwT3x4W6aA': '18aRB32lGhE06AwT3x4W6aA',
    'https://www.terabox.com/s/1CSGgK4fZaKbblLziT5qQeA': '1CSGgK4fZaKbblLziT5qQeA',
    'https://terabox.app/s/1CSGgK4fZaKbblLziT5qQeA': '1CSGgK4fZaKbblLziT5qQeA',
    'https://teraboxlink.com/s/1CSGgK4fZaKbblLziT5qQeA': '1CSGgK4fZaKbblLziT5qQeA',
    'terabox.com/s/1CSGgK4fZaKbblLziT5qQeA': '1CSGgK4fZaKbblLziT5qQeA',
  };
  for (const [url, expected] of Object.entries(cases)) {
    assert.equal(parseLink(url), expected, url);
  }
});

test('parseLink: query-style links', () => {
  assert.equal(
    parseLink('https://www.terabox.com/sharing/link?surl=CSGgK4fZaKbblLziT5qQeA&x=1'),
    'CSGgK4fZaKbblLziT5qQeA',
  );
  assert.equal(
    parseLink('https://www.1024tera.com/wap/share/filelist?surl=abc123XYZ'),
    'abc123XYZ',
  );
  assert.equal(
    parseLink('https://www.terabox.com/sharing/link?surl=1CSGgK4fZaKbblLziT5qQeA'),
    '1CSGgK4fZaKbblLziT5qQeA',
  );
});

test('parseLink: bare tokens and trimming', () => {
  assert.equal(parseLink('1CSGgK4fZaKbblLziT5qQeA'), '1CSGgK4fZaKbblLziT5qQeA');
  assert.equal(parseLink('  CSGgK4fZaKbblLziT5qQeA  '), 'CSGgK4fZaKbblLziT5qQeA');
  assert.equal(parseLink('"https://terabox.com/s/1abcdefgh"'), '1abcdefgh');
});

test('parseLink: rejects garbage', () => {
  for (const bad of ['', '   ', 'https://example.com/hello', 'https://www.terabox.com/', 'hi there']) {
    assert.throws(() => parseLink(bad), undefined, bad);
  }
});

test('surlCandidates: tries both the /s/ token and the raw surl', () => {
  assert.deepEqual(surlCandidates('1CSGgK4fZaKbblLziT5qQeA'), [
    '1CSGgK4fZaKbblLziT5qQeA',
    'CSGgK4fZaKbblLziT5qQeA',
  ]);
  assert.deepEqual(surlCandidates('CSGgK4fZaKbblLziT5qQeA'), ['CSGgK4fZaKbblLziT5qQeA']);
});

test('canonicalUrl keeps exactly one leading 1', () => {
  assert.equal(canonicalUrl('CSGgK4fZaKbblLziT5qQeA'), 'https://www.terabox.com/s/1CSGgK4fZaKbblLziT5qQeA');
});

// ---------------------------------------------------------------------------
// formatting
// ---------------------------------------------------------------------------

test('humanSize', () => {
  assert.equal(humanSize(0), '0 B');
  assert.equal(humanSize(512), '512 B');
  assert.equal(humanSize(1536), '1.5 KB');
  assert.equal(humanSize(1709862), '1.6 MB');
  assert.equal(humanSize(732854110), '698.9 MB');
  assert.equal(humanSize('9884035'), '9.4 MB');
  assert.equal(humanSize(null), null);
  assert.equal(humanSize('nope'), null);
});

test('hms', () => {
  assert.equal(hms(3483), '58:03');
  assert.equal(hms(3723), '1:02:03');
  assert.equal(hms(19), '0:19');
  assert.equal(hms(0), null);
});

test('iso', () => {
  assert.equal(iso(1767521280), '2026-01-04T10:08:00Z');
  assert.equal(iso(0), null);
});

test('hmacSign matches the site bundle vector', () => {
  assert.equal(
    hmacSign('0duboxTESTBROWSER1700000000'),
    '2532f9f3737485ba9cb2f839e32dc6a0d91064f7',
  );
});

// ---------------------------------------------------------------------------
// state parsing
// ---------------------------------------------------------------------------

test('parseInitialState', () => {
  const info = parseInitialState(STATE_HTML);
  assert.equal(info.shareid, 5111823362);
  assert.equal(info.username, 'CR***T');
  assert.equal(info.fileInfo.size, '732854110');
});

test('parseJsToken', () => {
  const tok = parseJsToken(STATE_HTML);
  assert.ok(tok);
  assert.equal(tok.length, 192);
});

test('parseInitialState rejects pages without state', () => {
  assert.throws(() => parseInitialState('<html>nothing</html>'), /__INITIAL_STATE__ missing/);
});

// ---------------------------------------------------------------------------
// file normalisation
// ---------------------------------------------------------------------------

test('fileObj maps a raw list entry', () => {
  const obj = TeraboxClient.fileObj({
    server_filename: 'a.mp4',
    path: '/x/a.mp4',
    fs_id: '1',
    isdir: '0',
    size: '1709862',
    md5: 'abc',
    category: '1',
    server_ctime: '1680868966',
    server_mtime: '1767521280',
    duration: '12',
    width: 640,
    height: 360,
    thumbs: { url1: 't1', icon: 'i' },
  });
  assert.equal(obj.name, 'a.mp4');
  assert.equal(obj.size_human, '1.6 MB');
  assert.equal(obj.category_name, 'video');
  assert.equal(obj.thumbnail, 't1');
  assert.equal(obj.duration_hms, '0:12');
  assert.equal(obj.is_dir, false);
});

// ---------------------------------------------------------------------------
// full assembly, network stubbed
// ---------------------------------------------------------------------------

function stubbedClient(info) {
  const client = new TeraboxClient({ delay: 0 });
  client.loadShare = async () => {
    client.surl = 'CSGgK4fZaKbblLziT5qQeA';
    client.jsToken = HEX;
    client.shareInfo = info;
    return info;
  };
  client.dlink = async () => ({
    url: null,
    error: { errno: 400310, errmsg: 'need verify_v2', status: 403, reason: 'captcha verification required (verify_v2)' },
    host: null,
    attempts: [{ host: 'https://www.terabox.com', errno: 400310 }],
  });
  client.captcha = async () => ({ image_url: 'https://captcha/img', vcode_str: 'x' });
  client.mediameta = async () => ({ duration: 3483, width: 1280, height: 720, real_md5: 'c52762c9' });
  client.resolveStream = async () => ({
    url: 'https://www.terabox.com/share/streaming?uk=4399669646871&fid=337115912380753',
    quality: 480,
    first_segment: 'https://v4.freeterabox.com/x.ts',
    segments: ['https://v4.freeterabox.com/x.ts', 'https://v4.freeterabox.com/y.ts'],
    window_seconds: 30,
    ended: true,
  });
  return client;
}

test('fetchAll: success schema with the dlink gate', async () => {
  const info = parseInitialState(STATE_HTML);
  const res = await stubbedClient(info).fetchAll('https://teraboxurl.com/s/1CSGgK4fZaKbblLziT5qQeA');

  assert.equal(res.status, 200);
  assert.equal(res.success, true);
  assert.equal(res.share.author.username, 'CR***T');
  assert.equal(res.share.author.uk, '4399669646871');
  assert.equal(res.file.name, 'getnewlink.com UUAIVT18.mp4');
  assert.equal(res.file.size, 732854110);
  assert.equal(res.file.size_human, '698.9 MB');
  assert.equal(res.file.duration_hms, '58:03');
  assert.equal(res.file.width, 1280);
  assert.match(res.play_url, /share\/streaming\?/);
  assert.equal(res.stream.quality_served, 480);
  assert.equal(res.stream.segment_count, 2);
  assert.equal(res.stream.anonymous_preview, true);
  assert.equal(res.download_url, null);
  assert.equal(res.download_error.errno, 400310);
  assert.equal(res.verify_required, true);
  assert.equal(res.captcha.image_url, 'https://captcha/img');
  assert.equal(res.share.total_size_human, '698.9 MB');
  assert.doesNotThrow(() => JSON.stringify(res));
});

test('fetchAll: direct link present when the session is allowed one', async () => {
  const info = parseInitialState(STATE_HTML);
  const client = stubbedClient(info);
  client.dlink = async () => ({
    url: 'https://direct/dl?fid=1',
    error: null,
    host: 'https://www.terabox.com',
    attempts: [{ host: 'https://www.terabox.com', errno: 0 }],
  });
  const res = await client.fetchAll('https://teraboxurl.com/s/1CSGgK4fZaKbblLziT5qQeA');
  assert.equal(res.download_url, 'https://direct/dl?fid=1');
  assert.equal(res.download_error, null);
  assert.equal(res.verify_required, false);
  assert.equal(res.captcha, null);
});

test('fetchAll: folder share lists every entry', async () => {
  const info = {
    errno: 0, shareid: 4242, uk: '9001', username: 'pack***r', surl: 'abc12345',
    ctime: 1700000000, filesTotal: 3, filePathList: ['/pack'], sign: 's', timestamp: 1700000000,
  };
  const client = new TeraboxClient({ delay: 0 });
  client.loadShare = async () => {
    client.surl = 'abc12345';
    client.shareInfo = info;
    client.jsToken = HEX;
    return info;
  };
  client.listDir = async (dir) => {
    assert.equal(dir, '/');
    return [
      { server_filename: 'a.mp4', isdir: '0', size: '100', fs_id: '1', category: '1' },
      { server_filename: 'b.mp4', isdir: '0', size: '200', fs_id: '2', category: '1' },
      { server_filename: 'c.mp4', isdir: '0', size: '300', fs_id: '3', category: '1' },
    ];
  };
  client.dlink = async () => ({ url: null, error: { errno: 400310, errmsg: 'need verify_v2' }, attempts: [] });
  client.captcha = async () => null;
  client.mediameta = async () => ({ duration: 10 });
  client.resolveStream = async () => ({
    url: 'https://www.terabox.com/share/streaming?a=1', quality: 480,
    first_segment: 'https://v/1.ts', segments: ['https://v/1.ts'], window_seconds: 10, ended: true,
  });

  const res = await client.fetchAll('https://terabox.com/s/abc12345');
  assert.equal(res.status, 200);
  assert.equal(res.files.length, 3);
  assert.equal(res.share.files_total, 3);
  assert.equal(res.share.total_size, 600);
  assert.equal(res.share.total_size_human, '600 B');
  assert.equal(res.file.name, 'a.mp4');
  assert.equal(res.files[2].name, 'c.mp4');
});

test('fetchAll: deleted share maps to 404 / errno 460030', async () => {
  const client = new TeraboxClient({ delay: 0 });
  client.loadShare = async () => {
    throw new TeraboxError(460030, 'dragdrop');
  };
  const res = await client.fetchAll('https://teraboxurl.com/s/1deadbeefdeadbeef');
  assert.equal(res.status, 404);
  assert.equal(res.success, false);
  assert.equal(res.error.errno, 460030);
});

test('fetchAll: bad quality never reaches the network', async () => {
  const res = await route({
    method: 'POST',
    path: '/api/resolve',
    body: JSON.stringify({ url: 'https://terabox.com/s/1abcdefgh', quality: 999 }),
    origin: 'http://localhost:3000',
  });
  assert.equal(res.status, 400);
  assert.equal(JSON.parse(res.body).success, false);
});

// ---------------------------------------------------------------------------
// tokens + router
// ---------------------------------------------------------------------------

test('stream tokens round-trip', () => {
  const token = encodeToken({ s: 'CSGgK4fZaKbblLziT5qQeA', f: '337115912380753', q: 480, n: 'a.mp4' });
  const back = decodeToken(token);
  assert.equal(back.s, 'CSGgK4fZaKbblLziT5qQeA');
  assert.equal(back.f, '337115912380753');
  assert.equal(back.q, 480);
});

test('bad stream tokens are rejected with 400', () => {
  assert.throws(() => decodeToken('not-a-token'), (err) => err instanceof TeraboxError && err.status === 400);
});

test('GET /api returns the endpoint index', async () => {
  const res = await route({ method: 'GET', path: '/api', query: {}, origin: 'http://localhost:3000' });
  assert.equal(res.status, 200);
  const data = JSON.parse(res.body);
  assert.equal(data.name, 'TeraVortex API');
  assert.ok(data.endpoints.some((e) => e.path === '/api/resolve'));
  assert.ok(data.quality.includes(480));
  assert.match(data.disclaimer, /Educational/i);
});

test('GET /api/health is cheap and green', async () => {
  const res = await route({ method: 'GET', path: '/api/health', query: {}, origin: 'http://localhost:3000' });
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body).ok, true);
});

test('unknown endpoint answers 404 JSON', async () => {
  const res = await route({ method: 'GET', path: '/api/nope', query: {}, origin: 'http://localhost:3000' });
  assert.equal(res.status, 404);
  assert.equal(JSON.parse(res.body).success, false);
});

test('OPTIONS is answered for CORS preflight', async () => {
  const res = await route({ method: 'OPTIONS', path: '/api/resolve', query: {}, origin: 'http://x' });
  assert.equal(res.status, 204);
  assert.equal(res.headers['access-control-allow-origin'], '*');
});

test('quality map exposes what anonymous sessions can get', () => {
  assert.equal(QUALITY_TYPES[480], 'M3U8_FLV_264_480');
  assert.equal(QUALITY_TYPES[2160], 'M3U8_AUTO_4K');
});
