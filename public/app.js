/* TeraVortex front end — plain DOM, no framework. */

const $ = (sel, root = document) => root.querySelector(sel);
const output = $('#output');
const toasts = $('#toasts');

let player = null;
let lastResult = null;

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function icons() {
  if (window.lucide) window.lucide.createIcons();
}

/* Light/dark toggle — DaisyUI data-theme, persisted. */
document.addEventListener('DOMContentLoaded', () => {
  $('#theme-toggle')?.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'light'
      ? 'night' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('teravortex-theme', next); } catch { /* ignore */ }
    toast(next === 'light' ? 'Light mode on' : 'Dark mode on');
  });
});

function toast(message, kind = 'info') {
  const el = document.createElement('div');
  el.className = `alert alert-${kind} shadow-lg text-sm`;
  el.innerHTML = `<span>${esc(message)}</span>`;
  toasts.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

function fmtBytes(n) {
  if (n === null || n === undefined) return '—';
  const x = Number(n);
  if (!Number.isFinite(x)) return '—';
  if (x < 1024) return `${x} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = x;
  let i = -1;
  do { v /= 1024; i += 1; } while (v >= 1024 && i < units.length - 1);
  return `${v.toFixed(1)} ${units[i]}`;
}

async function copy(text, label = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast(label, 'success');
  } catch {
    toast('Clipboard blocked by the browser', 'warning');
  }
}

/* ───────────────────────── render ───────────────────────── */

function errorHint(res) {
  const errno = Number(res.error?.errno);
  if (errno === 460030) {
    return 'This share looks deleted or expired (errno 460030). Check the link, or ask the sender for a fresh one.';
  }
  if (errno === -1 || res.status === 502) {
    return 'Network failure reaching TeraBox mirrors — the share may still exist. Wait a minute and try again.';
  }
  if (errno === -2) {
    return 'TeraBox throttled the request (no share data returned). Wait a minute and retry.';
  }
  if (res.status === 429) return 'Too many requests — wait a minute and try again.';
  return 'Check the link, or confirm the share is still public.';
}

function renderError(res, link) {
  output.innerHTML = `
    <div class="card border border-error/40 bg-base-100 shadow-xl">
      <div class="card-body gap-3">
        <div class="flex items-center gap-3">
          <span class="grid size-10 place-items-center rounded-lg bg-error/15 text-error">
            <i data-lucide="triangle-alert" class="size-5"></i>
          </span>
          <div>
            <h2 class="card-title text-base">Could not resolve that link</h2>
            <p class="text-sm text-base-content/60 font-mono break-all">${esc(link)}</p>
          </div>
          <span class="badge badge-error badge-outline ml-auto">${esc(res.status ?? '?')}</span>
        </div>
        <div class="alert alert-error text-sm">
          <span>${esc(res.error?.message || res.error?.errmsg || 'unknown error')}</span>
        </div>
        <p class="text-xs text-base-content/50">${errorHint(res)}</p>
      </div>
    </div>`;
  icons();
}

function stat(label, value) {
  return `<div class="stat px-4 py-3">
      <div class="stat-title text-[11px] uppercase tracking-wide">${esc(label)}</div>
      <div class="stat-value text-lg font-semibold leading-tight">${esc(value)}</div>
    </div>`;
}

function renderResult(res) {
  lastResult = res;
  const f = res.file || {};
  const s = res.share || {};
  const stream = res.stream || {};
  const proxy = res.proxy || {};

  const thumb = f.thumbnail
    ? `<img src="${esc(f.thumbnail)}" alt="" class="h-full w-full object-cover" loading="lazy" />`
    : `<div class="grid h-full w-full place-items-center bg-base-300 text-base-content/40">
         <i data-lucide="film" class="size-10"></i>
       </div>`;

  const badges = [];
  if (res.status === 200) badges.push(`<span class="badge badge-success badge-sm gap-1"><i data-lucide="check" class="size-3"></i>200</span>`);
  if (f.category_name) badges.push(`<span class="badge badge-ghost badge-sm">${esc(f.category_name)}</span>`);
  if (stream.quality_served) badges.push(`<span class="badge badge-primary badge-sm">${esc(stream.quality_served)}p</span>`);
  if (f.is_dir) badges.push(`<span class="badge badge-info badge-sm">folder</span>`);

  const alerts = [];
  if (res.verify_required) {
    alerts.push(`
      <div role="alert" class="alert alert-warning text-sm items-start">
        <i data-lucide="shield-alert" class="size-4 shrink-0 mt-0.5"></i>
        <div>
          <b>Direct link is captcha-gated.</b>
          <code class="font-mono text-xs">/share/download</code> answered
          <code class="font-mono text-xs">errno ${esc(res.download_error?.errno)} · ${esc(res.download_error?.errmsg)}</code>.
          A signed-in <code class="font-mono text-xs">ndus</code> cookie unlocks it — pass
          <code class="font-mono text-xs">--cookie</code> locally or the <code class="font-mono text-xs">cookie</code> field in <code class="font-mono text-xs">/api/resolve</code>.
          The stream proxy below still works.
        </div>
      </div>`);
  }
  if (stream.anonymous_preview) {
    alerts.push(`
      <div role="alert" class="alert alert-info text-sm items-start">
        <i data-lucide="info" class="size-4 shrink-0 mt-0.5"></i>
        <div>
          Anonymous sessions get one <b>~${esc(stream.window_seconds ?? 30)}s window</b> per playlist
          (${esc(stream.segment_count ?? 0)} segments of a ${esc(f.duration_hms || 'longer')} file).
          Short clips download whole; longer ones need a signed-in cookie.
        </div>
      </div>`);
  }
  if (stream.note) {
    alerts.push(`<div role="alert" class="alert text-sm items-start"><i data-lucide="gauge" class="size-4 shrink-0 mt-0.5"></i><div>${esc(stream.note)}</div></div>`);
  }

  const filesRows = (res.files || []).map((x) => `
    <tr>
      <td class="max-w-[22rem] truncate font-mono text-xs" title="${esc(x.name)}">${esc(x.name)}</td>
      <td class="text-xs whitespace-nowrap">${esc(x.size_human || fmtBytes(x.size))}</td>
      <td class="text-xs whitespace-nowrap">${esc(x.duration_hms || '—')}</td>
      <td class="text-xs whitespace-nowrap">${esc(x.category_name || '')}</td>
    </tr>`).join('');

  output.innerHTML = `
    <div class="space-y-6">
      <div class="card overflow-hidden border border-base-300 bg-base-100 shadow-2xl lg:card-side">
        <figure class="relative h-56 shrink-0 overflow-hidden bg-base-300 lg:h-72 lg:w-80">${thumb}</figure>
        <div class="card-body gap-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <h2 class="card-title text-lg break-all sm:text-xl">${esc(f.name || '—')}</h2>
            <div class="flex flex-wrap items-center gap-1">${badges.join('')}</div>
          </div>

          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content/60">
            <span class="inline-flex items-center gap-1">
              <i data-lucide="user-round" class="size-3.5"></i>
              ${esc(s.author?.username || 'unknown')}
            </span>
            <span class="inline-flex items-center gap-1">
              <i data-lucide="globe" class="size-3.5"></i>${esc(s.country || '—')}
            </span>
            <span class="inline-flex items-center gap-1">
              <i data-lucide="calendar" class="size-3.5"></i>${esc((s.created_at || '').slice(0, 10) || '—')}
            </span>
            <span class="inline-flex items-center gap-1">
              <i data-lucide="timer" class="size-3.5"></i>${esc(res.elapsed_ms ?? '?')} ms
            </span>
          </div>

          <div class="stats stats-vertical w-full border border-base-300 bg-base-200 sm:stats-horizontal">
            ${stat('Size', f.size_human || fmtBytes(f.size))}
            ${stat('Duration', f.duration_hms || '—')}
            ${stat('Resolution', f.width && f.height ? `${f.width}×${f.height}` : '—')}
            ${stat('Files', String(s.files_total ?? (res.files || []).length))}
          </div>

          <div class="card-actions flex-wrap items-center gap-2">
            <button id="play-btn" class="btn btn-primary btn-sm gap-2">
              <i data-lucide="play" class="size-4"></i> Play stream
            </button>
            ${proxy.download
              ? `<a href="${esc(proxy.download)}" class="btn btn-secondary btn-sm gap-2">
                   <i data-lucide="download" class="size-4"></i> Download
                 </a>`
              : ''}
            ${res.download_url
              ? `<a href="${esc(res.download_url)}" class="btn btn-accent btn-sm gap-2">
                   <i data-lucide="zap" class="size-4"></i> Direct file
                 </a>`
              : ''}
            <button id="copy-json" class="btn btn-ghost btn-sm gap-2">
              <i data-lucide="clipboard-copy" class="size-4"></i> Copy JSON
            </button>
          </div>
        </div>
      </div>

      ${alerts.join('')}

      <div class="grid gap-6 lg:grid-cols-3">
        <div class="card border border-base-300 bg-base-100 lg:col-span-2">
          <div class="card-body p-0">
            <video id="player" class="aspect-video w-full bg-black" controls playsinline
                   poster="${esc(f.thumbnail || '')}"></video>
            <div class="flex flex-wrap items-center gap-2 p-3">
              <label class="flex items-center gap-1 text-xs">
                <span class="text-base-content/60">Quality</span>
                <select id="player-quality" class="select select-bordered select-xs">
                  ${[360, 480, 720, 1080].map((q) =>
                    `<option value="${q}" ${q === Number(stream.quality_served || 480) ? 'selected' : ''}>${q}p</option>`).join('')}
                </select>
              </label>
              <label class="flex items-center gap-1 text-xs">
                <span class="text-base-content/60">Speed</span>
                <select id="player-speed" class="select select-bordered select-xs">
                  ${[0.5, 0.75, 1, 1.25, 1.5, 2].map((v) =>
                    `<option value="${v}" ${v === 1 ? 'selected' : ''}>${v}×</option>`).join('')}
                </select>
              </label>
              <span class="ml-auto text-xs text-base-content/40">double-tap sides: ±10s</span>
            </div>
          </div>
        </div>

        <div class="card border border-base-300 bg-base-100">
          <div class="card-body gap-3">
            <h3 class="card-title text-base gap-2"><i data-lucide="radio" class="size-4 text-primary"></i> Stream</h3>
            <div class="space-y-2 text-xs">
              <div class="flex items-center justify-between gap-2">
                <span class="text-base-content/50">served</span>
                <span class="font-mono">${esc(stream.quality_served ?? '—')}p</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-base-content/50">segments</span>
                <span class="font-mono">${esc(stream.segment_count ?? 0)}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-base-content/50">window</span>
                <span class="font-mono">${esc(stream.window_seconds ?? '—')}s</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-base-content/50">type</span>
                <span class="font-mono">HLS · mpegts</span>
              </div>
            </div>
            <div class="divider my-0"></div>
            <div class="flex flex-col gap-2">
              <button class="btn btn-outline btn-xs justify-start gap-2" data-copy="${esc(proxy.playlist || '')}">
                <i data-lucide="copy" class="size-3"></i> copy playlist url
              </button>
              <a class="btn btn-outline btn-xs justify-start gap-2" href="${esc(proxy.playlist || '#')}" target="_blank" rel="noreferrer">
                <i data-lucide="external-link" class="size-3"></i> open .m3u8
              </a>
            </div>
          </div>
        </div>
      </div>

      <div role="tablist" class="tabs tabs-boxed w-fit bg-base-100">
        <button role="tab" class="tab tab-active" data-tab="json">JSON</button>
        <button role="tab" class="tab" data-tab="files">Files (${(res.files || []).length})</button>
        <button role="tab" class="tab" data-tab="downloads">Download</button>
      </div>

      <div data-panel="json" class="card border border-base-300 bg-base-100">
        <div class="card-body">
          <pre class="max-h-[28rem] overflow-auto rounded-box bg-base-300 p-4 text-xs leading-relaxed"><code>${esc(JSON.stringify(res, null, 2))}</code></pre>
        </div>
      </div>

      <div data-panel="files" class="card hidden border border-base-300 bg-base-100">
        <div class="card-body">
          <div class="overflow-x-auto">
            <table class="table table-zebra table-sm">
              <thead><tr><th>Name</th><th>Size</th><th>Duration</th><th>Kind</th></tr></thead>
              <tbody>${filesRows || '<tr><td colspan="4" class="text-center text-sm text-base-content/50">no files</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div data-panel="downloads" class="card hidden border border-base-300 bg-base-100">
        <div class="card-body gap-3">
          <h3 class="card-title text-base gap-2"><i data-lucide="download" class="size-4"></i> Download options</h3>
          <div class="overflow-x-auto">
            <table class="table table-sm">
              <tbody>
                <tr>
                  <td class="w-40 text-base-content/60">direct dlink</td>
                  <td class="break-all font-mono text-xs">${res.download_url ? esc(res.download_url) : '<span class="text-base-content/40">gated — needs a signed-in cookie</span>'}</td>
                </tr>
                <tr>
                  <td class="text-base-content/60">stream proxy</td>
                  <td class="break-all font-mono text-xs">${proxy.download ? esc(proxy.download) : '—'}</td>
                </tr>
                <tr>
                  <td class="text-base-content/60">attempts</td>
                  <td class="font-mono text-xs">${esc((res.dlink_attempts || []).map((a) => `${a.host?.split('//')[1]}:${a.errno}`).join(', ') || '—')}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="text-xs text-base-content/50">
            The stream proxy sends the file the session is allowed to see. With a signed-in
            cookie the direct dlink is the original byte-for-byte file.
          </p>
        </div>
      </div>
    </div>`;

  icons();

  $('#copy-json')?.addEventListener('click', () => copy(JSON.stringify(lastResult, null, 2), 'JSON copied'));
  $('#play-btn')?.addEventListener('click', () => play(proxy.playlist));
  wirePlayerControls(res);
  output.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => copy(btn.dataset.copy || '', 'Playlist URL copied'));
  });
  output.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      output.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('tab-active', t === tab));
      output.querySelectorAll('[data-panel]').forEach((p) => {
        p.classList.toggle('hidden', p.dataset.panel !== tab.dataset.tab);
      });
    });
  });

  output.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (proxy.playlist) play(proxy.playlist);
}

function wirePlayerControls(res) {
  const video = $('#player');
  if (!video) return;
  const key = `teravortex-pos:${res.file?.name || res.query?.surl || 'video'}`;

  $('#player-speed')?.addEventListener('change', (e) => {
    video.playbackRate = Number(e.target.value) || 1;
  });
  $('#player-quality')?.addEventListener('change', async (e) => {
    // Quality lives inside the signed token, so re-resolve at the new quality.
    const link = res.query?.canonical_url;
    if (!link) return;
    toast(`Switching to ${e.target.value}p…`);
    try {
      const r = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: link, quality: Number(e.target.value), dlink: false }),
      });
      const data = await r.json();
      if (data.success && data.proxy?.playlist) {
        const at = video.currentTime;
        play(data.proxy.playlist);
        video.addEventListener('loadedmetadata', () => { video.currentTime = at; }, { once: true });
      } else {
        toast(data.error?.message || 'quality not available', 'warning');
      }
    } catch (err) {
      toast(`quality switch failed: ${err.message}`, 'error');
    }
  });

  // resume position
  video.addEventListener('timeupdate', () => {
    if (video.currentTime > 5 && !video.ended) {
      try { localStorage.setItem(key, String(Math.floor(video.currentTime))); } catch { /* ignore */ }
    }
  });
  video.addEventListener('ended', () => {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  });
  video.addEventListener('loadedmetadata', () => {
    try {
      const saved = Number(localStorage.getItem(key) || 0);
      if (saved > 5 && saved < video.duration - 5) {
        video.currentTime = saved;
        toast(`Resumed at ${Math.floor(saved / 60)}:${String(saved % 60).padStart(2, '0')}`);
      }
    } catch { /* ignore */ }
  }, { once: true });

  // double-tap / double-click seek: left third -10s, right third +10s
  let lastTap = 0;
  video.addEventListener('click', (e) => {
    const now = Date.now();
    if (now - lastTap < 350) {
      const rect = video.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      if (x < 0.35) video.currentTime = Math.max(0, video.currentTime - 10);
      else if (x > 0.65) video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
    }
    lastTap = now;
  });
}

function play(url) {
  const video = $('#player');
  if (!video || !url) return;
  if (player) {
    player.destroy();
    player = null;
  }
  if (window.Hls && window.Hls.isSupported()) {
    player = new window.Hls({ enableWorker: true, lowLatencyMode: false });
    player.loadSource(url);
    player.attachMedia(video);
    player.on(window.Hls.Events.ERROR, (_e, data) => {
      if (data?.fatal) toast(`stream error: ${data.details}`, 'error');
    });
    video.play().catch(() => {});
  } else {
    video.src = url;
    video.play().catch(() => {});
  }
}

/* ───────────────────────── actions ───────────────────────── */

let busy = false;

async function resolve(link) {
  if (busy) return;
  if (!link) {
    toast('Paste a TeraBox share link first', 'warning');
    return;
  }
  busy = true;
  const btn = $('#resolve-btn');
  const label = $('#resolve-btn-label');
  btn.classList.add('btn-disabled');
  label.textContent = 'Resolving';

  try {
    const res = await fetch('/api/resolve', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: link,
        quality: Number($('#quality').value),
        recursive: $('#recursive').checked,
        dlink: $('#want-dlink').checked,
      }),
    });
    const data = await res.json();
    if (!data.success) renderError(data, link);
    else renderResult(data);
  } catch (err) {
    toast(`request failed: ${err.message}`, 'error');
  } finally {
    busy = false;
    label.textContent = 'Resolve';
    btn.classList.remove('btn-disabled');
  }
}

$('#resolve-form').addEventListener('submit', (event) => {
  event.preventDefault();
  resolve($('#link').value.trim());
});

document.addEventListener('DOMContentLoaded', icons);
icons();
