// IppO ブラウザの画面: アドレスバーと、プロキシで開いたページの枠 (iframe)。ページは /px/<トークン>/... で読む (proxy.js)
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const view = $('#view'), addr = $('#addr');
  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('px_' + k)); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem('px_' + k, JSON.stringify(v)); } catch {} } };
  const seen = new Map();
  let tok = null, exp = 0, js = store.get('js', true), cur = '', fee = 25, ytCur = null, ytPrev = '';
  const yt = $('#yt'), ytf = $('#ytf');
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2400); }
  async function api(path, body) {
    const r = await fetch('/api/px' + path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '通信できませんでした'); return j;
  }
  async function session(force) {
    if (!force && tok && exp - Date.now() > 10 * 60e3) return tok;
    const r = await api('/session', { js }); tok = r.token; exp = r.exp; showCoins(r); return tok;
  }
  // 利用料 (1 分 25 コイン): ページか動画を開いて画面が見えているあいだ 20 秒ごとに合図。足りなければ止める
  function showCoins(r) { if (r && typeof r.coins === 'number') { $('#coins').textContent = $('#coins2').textContent = r.coins.toLocaleString(); } if (r && r.fee) fee = r.fee; }
  const using = () => !document.hidden && (!view.hidden || !yt.hidden);
  async function tick() {
    const r = await fetch('/api/px/tick', { method: 'POST', credentials: 'same-origin' }).catch(() => null);
    if (!r) return true;
    const j = await r.json().catch(() => ({})); showCoins(j);
    if (r.status === 402) { noCoin(); return false; }
    return r.ok;
  }
  function noCoin() { home(); $('#nocoin').hidden = false; }
  $('#nocoinok').onclick = () => { $('#nocoin').hidden = true; };
  setInterval(() => { if (using()) tick(); }, 20e3);
  document.addEventListener('visibilitychange', () => { if (using()) tick(); });
  // YouTube の URL → 動画 (id・はじまりの秒)・検索語
  function ytInfo(u) {
    let x; try { x = new URL(u); } catch { return null; }
    if (!/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i.test(x.hostname)) return null;
    const ok = (v) => (/^[\w-]{11}$/.test(v || '') ? v : null);
    let id = null;
    if (/youtu\.be$/i.test(x.hostname)) id = ok(x.pathname.split('/')[1]);
    else if (x.pathname === '/watch') id = ok(x.searchParams.get('v'));
    else { const m = x.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/); if (m) id = m[1]; }
    const hms = String(x.searchParams.get('t') || x.searchParams.get('start') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    const t = hms ? (+hms[1] || 0) * 3600 + (+hms[2] || 0) * 60 + (+hms[3] || 0) : 0;
    const q = x.pathname === '/results' ? String(x.searchParams.get('search_query') || x.searchParams.get('q') || '') : '';
    return { id, t, q };
  }
  const ytSearch = (q) => 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent('site:youtube.com ' + q);
  async function openYt(id, t) {
    if (!/^[\w-]{11}$/.test(id)) return;
    try { await session(); } catch (e) { toast(e.message); return; }
    if (!(await tick())) return;
    if (!view.hidden && cur) ytPrev = cur;
    ytCur = { id, t: Math.max(0, Math.floor(+t || 0)) };
    const watch = 'https://www.youtube.com/watch?v=' + id + (ytCur.t ? '&t=' + ytCur.t + 's' : '');
    cur = watch; addr.value = watch; addr.blur(); remember(watch, '');
    $('#start').hidden = true; view.hidden = true; view.removeAttribute('src'); $('#prog').hidden = true; yt.hidden = false;
    ytf.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0' + (ytCur.t ? '&start=' + ytCur.t : '');
    $('#ytback').hidden = !ytPrev;
  }
  function closeYt() { if (!yt.hidden) { yt.hidden = true; ytf.removeAttribute('src'); ytCur = null; } }
  const ytForm = (f, inp) => { f.onsubmit = (e) => { e.preventDefault(); const q = inp.value.trim(); if (q) { inp.blur(); go(ytSearch(q)); } }; };
  ytForm($('#ytq'), $('#ytin')); ytForm($('#ytq2'), $('#ytin2'));
  $('#ytopen').onclick = () => { if (cur) window.open(cur, '_blank', 'noopener'); };
  $('#ytback').onclick = () => { const p = ytPrev; ytPrev = ''; if (p) go(p); };
  // ページの中 (入れ子の枠もふくむ) の窓か
  function inside(src, w, d) { if (!w || d > 4) return false; try { for (let i = 0; i < w.length; i++) { if (w[i] === src || inside(src, w[i], d + 1)) return true; } } catch {} return false; }
  // 入力 → URL (URL らしくなければ検索)
  function toUrl(s) {
    s = s.trim(); if (!s) return null;
    if (/^https?:\/\//i.test(s)) { try { return new URL(s).href; } catch { return null; } }
    if (!/\s/.test(s) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(s)) { try { return new URL('https://' + s).href; } catch {} }
    return 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(s);
  }
  const pxPath = (u) => { const x = new URL(u); return `/px/${tok}/${x.protocol.slice(0, -1)}/${x.host}${x.pathname}${x.search}${x.hash}`; };
  async function go(u) {
    if (!u) return;
    const y = ytInfo(u);
    if (y && y.id) return openYt(y.id, y.t);
    if (y) u = y.q ? ytSearch(y.q) : null;
    if (!u) { home(); $('#ytin').focus(); return; }
    try { await session(); } catch (e) { toast(e.message); return; }
    if (!(await tick())) return;
    closeYt();
    cur = u; addr.value = u; addr.blur();
    $('#start').hidden = true; view.hidden = false; $('#prog').hidden = false;
    view.src = pxPath(u); remember(u, '');
  }
  function remember(u, title) {
    let r = store.get('recent', []).filter((x) => x.u !== u); r.unshift({ u, t: title || (r.find((x) => x.u === u) || {}).t || '' }); store.set('recent', r.slice(0, 20));
  }
  function setTitle(u, t) { const r = store.get('recent', []); const x = r.find((y) => y.u === u); if (x && t) { x.t = t; store.set('recent', r); } }
  function home() {
    closeYt(); ytPrev = '';
    view.hidden = true; view.removeAttribute('src'); $('#start').hidden = false; addr.value = ''; cur = ''; $('#prog').hidden = true;
    const r = store.get('recent', []), box = $('#recent'); box.textContent = '';
    if (r.length) { const h = document.createElement('h2'); h.textContent = '最近ひらいたページ (この端末だけ)'; box.append(h); }
    for (const x of r) { const b = document.createElement('button'); const t = document.createElement('b'); t.textContent = x.t || x.u; const s = document.createElement('span'); s.textContent = x.u; b.append(t, s); b.onclick = () => go(x.u); box.append(b); }
  }
  view.addEventListener('load', () => { $('#prog').hidden = true; });
  // ページの中の px-client.js からの知らせ (今の URL・題名)。この枠のページからのものだけ受けとる
  window.addEventListener('message', (e) => {
    if (!e.data || typeof e.data !== 'object' || e.data.src !== 'ippo-px') return;
    // YouTube の動画: ページそのものなら自動で、ページの中の埋めこみはボタンを押したときだけプレイヤーへ
    if (e.data.type === 'yt' && (e.source === view.contentWindow || (e.data.click && inside(e.source, view.contentWindow, 0)))) {
      if (typeof e.data.id === 'string') openYt(e.data.id, e.data.t);
      else if (e.source === view.contentWindow) { const q = typeof e.data.q === 'string' ? e.data.q.slice(0, 200) : ''; if (q) go(ytSearch(q)); else { home(); $('#ytin').focus(); } }
      return;
    }
    if (e.source !== view.contentWindow) return;
    if (e.data.type === 'lost' && e.origin === location.origin && typeof e.data.path === 'string') {
      const u = seen.get(e.data.path) || (() => { try { return new URL(e.data.path, cur || 'https://invalid/').href; } catch { return ''; } })();
      if (u && !/^https:\/\/invalid\//.test(u)) go(u); else home();
      return;
    }
    if (e.data.type === 'nav' && typeof e.data.url === 'string' && /^https?:\/\//.test(e.data.url)) {
      cur = e.data.url; if (document.activeElement !== addr) addr.value = cur;
      try { const x = new URL(cur); seen.set(x.pathname + x.search + x.hash, cur); if (seen.size > 300) seen.delete(seen.keys().next().value); } catch {}
      if (typeof e.data.title === 'string') setTitle(cur, e.data.title);
    }
  });
  const send = (type) => { try { view.contentWindow.postMessage({ src: 'ippo-px', type }, '*'); } catch {} };
  $('#go').onsubmit = (e) => { e.preventDefault(); const u = toUrl(addr.value); if (u) go(u); else toast('URL の形が正しくありません'); };
  $('#back').onclick = () => (view.hidden ? null : js ? send('back') : toast('JavaScript が切りのときは、もどれません'));
  $('#fwd').onclick = () => (view.hidden ? null : js ? send('fwd') : toast('JavaScript が切りのときは、すすめません'));
  $('#reload').onclick = () => { if (ytCur) openYt(ytCur.id, ytCur.t); else if (cur) go(cur); };
  $('#back').addEventListener('click', () => { if (!yt.hidden && ytPrev) $('#ytback').click(); });
  $('#menu').onclick = (e) => { e.stopPropagation(); $('#pop').hidden = !$('#pop').hidden; };
  document.addEventListener('click', (e) => { if (!$('#pop').hidden && !$('#pop').contains(e.target)) $('#pop').hidden = true; });
  const jsBox = $('#js'); jsBox.checked = js;
  jsBox.onchange = async () => { js = jsBox.checked; store.set('js', js); try { await session(true); toast(js ? 'JavaScript を動かします' : 'JavaScript を切りました'); if (cur) go(cur); } catch (e) { toast(e.message); } };
  $('#home').onclick = () => { $('#pop').hidden = true; home(); };
  $('#clear').onclick = async () => { $('#pop').hidden = true; try { await api('/clear'); toast('クッキーを消しました'); if (cur) go(cur); } catch (e) { toast(e.message); } };
  $('#open').onclick = () => { $('#pop').hidden = true; if (cur) window.open(cur, '_blank', 'noopener'); };
  $('#exit').onclick = () => window.parent.postMessage({ source: 'ippo-px', type: 'exit' }, location.origin);
  if (window.parent === window) $('#exit').hidden = true;
  home();
  session().catch((e) => toast(e.message));
  window.__px = { go, openYt, get tok() { return tok; } };
})();
