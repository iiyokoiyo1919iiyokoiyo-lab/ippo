// IppO ブラウザの画面: アドレスバーと、プロキシで開いたページの枠 (iframe)。ページは /px/<トークン>/... で読む (proxy.js)
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const view = $('#view'), addr = $('#addr');
  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('px_' + k)); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem('px_' + k, JSON.stringify(v)); } catch {} } };
  let tok = null, exp = 0, js = store.get('js', true), cur = '';
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2400); }
  async function api(path, body) {
    const r = await fetch('/api/px' + path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '通信できませんでした'); return j;
  }
  async function session(force) {
    if (!force && tok && exp - Date.now() > 10 * 60e3) return tok;
    const r = await api('/session', { js }); tok = r.token; exp = r.exp; return tok;
  }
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
    try { await session(); } catch (e) { toast(e.message); return; }
    cur = u; addr.value = u; addr.blur();
    $('#start').hidden = true; view.hidden = false; $('#prog').hidden = false;
    view.src = pxPath(u); remember(u, '');
  }
  function remember(u, title) {
    let r = store.get('recent', []).filter((x) => x.u !== u); r.unshift({ u, t: title || (r.find((x) => x.u === u) || {}).t || '' }); store.set('recent', r.slice(0, 20));
  }
  function setTitle(u, t) { const r = store.get('recent', []); const x = r.find((y) => y.u === u); if (x && t) { x.t = t; store.set('recent', r); } }
  function home() {
    view.hidden = true; view.removeAttribute('src'); $('#start').hidden = false; addr.value = ''; cur = ''; $('#prog').hidden = true;
    const r = store.get('recent', []), box = $('#recent'); box.textContent = '';
    if (r.length) { const h = document.createElement('h2'); h.textContent = '最近ひらいたページ (この端末だけ)'; box.append(h); }
    for (const x of r) { const b = document.createElement('button'); const t = document.createElement('b'); t.textContent = x.t || x.u; const s = document.createElement('span'); s.textContent = x.u; b.append(t, s); b.onclick = () => go(x.u); box.append(b); }
  }
  view.addEventListener('load', () => { $('#prog').hidden = true; });
  // ページの中の px-client.js からの知らせ (今の URL・題名)。この枠のページからのものだけ受けとる
  window.addEventListener('message', (e) => {
    if (e.source !== view.contentWindow || !e.data || typeof e.data !== 'object' || e.data.src !== 'ippo-px') return;
    if (e.data.type === 'nav' && typeof e.data.url === 'string' && /^https?:\/\//.test(e.data.url)) {
      cur = e.data.url; if (document.activeElement !== addr) addr.value = cur;
      if (typeof e.data.title === 'string') setTitle(cur, e.data.title);
    }
  });
  const send = (type) => { try { view.contentWindow.postMessage({ src: 'ippo-px', type }, '*'); } catch {} };
  $('#go').onsubmit = (e) => { e.preventDefault(); const u = toUrl(addr.value); if (u) go(u); else toast('URL の形が正しくありません'); };
  $('#back').onclick = () => (view.hidden ? null : js ? send('back') : toast('JavaScript が切りのときは、もどれません'));
  $('#fwd').onclick = () => (view.hidden ? null : js ? send('fwd') : toast('JavaScript が切りのときは、すすめません'));
  $('#reload').onclick = () => { if (cur) go(cur); };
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
  window.__px = { go, get tok() { return tok; } };
})();
