// パズリエ — 毎日のペンシルパズル (画面)。答え合わせはサーバー。とちゅうの盤面は localStorage (pz:問題のID) に残す。文字はエスケープして出す
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function api(path, body) {
    const r = await fetch('/api/pz' + path, body ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { if (window.parent !== window) window.parent.postMessage({ source: 'ippo-pz', type: 'login' }, location.origin); throw new Error('ログインしてください'); }
    if (!r.ok) throw new Error(j.error || '通信できませんでした');
    return j;
  }
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2400); }
  const fmtMs = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const fmtDay = (d) => { const [y, m, dd] = d.split('-'); const w = '日月火水木金土'[new Date(Date.UTC(+y, m - 1, +dd)).getUTCDay()]; return `${+m}月${+dd}日 (${w})`; };
  const dayOfId = (id) => `20${id.slice(1, 3)}-${id.slice(3, 5)}-${id.slice(5, 7)}`;
  const ICON = { sudoku: '9', nonogram: '▦', shikaku: '▭', binary: '◐', skyscraper: '▥', futoshiki: '<', liar: '?', zebra: '≡' };
  const store = { get(k) { try { return JSON.parse(localStorage.getItem('pz:' + k) || 'null'); } catch { return null; } }, set(k, v) { try { localStorage.setItem('pz:' + k, JSON.stringify(v)); } catch {} } };
  let dayCache = new Map(), skew = 0, tick = null;
  const now = () => Date.now() - skew;
  async function loadDay(d, force) {
    if (!force && dayCache.has(d || 'today')) return dayCache.get(d || 'today');
    const r = await api('/day/' + (d || '')); if (r.now) skew = Date.now() - r.now;
    dayCache.set(d || 'today', r); dayCache.set(r.day, r); return r;
  }
  const statusOf = (pl) => pl.solved ? `<span class="st ok">✓ ${fmtMs(pl.ms)}${pl.rank ? ` ・ ${pl.rank} 位` : ''}</span>` : pl.gaveup ? '<span class="st gv">答えを見た</span>' : pl.started ? '<span class="st go">とちゅう</span>' : '<span class="st nw">まだ</span>';

  // ───────── 一覧 (今日・過去の日) ─────────
  async function viewDay(d) {
    clearInterval(tick); app.innerHTML = '<div class="load">よみこみ中…</div>';
    const r = await loadDay(d, true);
    const solved = r.puzzles.filter((p) => p.play.solved).length;
    app.innerHTML = `<section class="hero"><div><small>${r.isToday ? '今日の問題' : '過去の問題'}</small><b>${fmtDay(r.day)}</b><span>${solved} / ${r.puzzles.length} 問クリア</span></div>
        ${r.isToday ? `<div class="cd"><small>次の問題まで</small><b id="cd">--:--:--</b></div>` : `<button class="btn ghost" data-go="">今日へ</button>`}</section>
      ${r.isToday && r.coins && r.coins.have != null ? `<section class="coin">🪙 今日の問題をその日に解くと <b>+${r.coins.solve}</b>、4 問ぜんぶで さらに <b>+${r.coins.all}</b> (ぶんバトと共通のコイン)。今日かせいだ <b>${r.coins.today}</b>・持っている ${Number(r.coins.have).toLocaleString()}</section>` : ''}
      <div class="list">${r.puzzles.map((p, i) => `<button class="pc g-${esc(p.genre)}" data-p="${esc(p.id)}">
        <span class="ic">${esc(ICON[p.genre] || '?')}</span>
        <span class="bd"><small>${p.kind === 'logic' ? '論理パズル' : `ペンシルパズル ${i + 1}`}</small><b>${esc(p.name)}</b><em>${p.play.solvedBy} 人がクリア${p.play.best ? ` ・ 最速 ${fmtMs(p.play.best)}` : ''}</em></span>
        ${statusOf(p.play)}</button>`).join('')}</div>
      <p class="note">毎日 0 時に、別々のジャンルのペンシルパズル 3 問と論理パズル 1 問が出ます。どの問題も答えは 1 つだけです。</p>`;
    if (r.isToday) { const f = () => { const el = $('#cd'); if (!el) return clearInterval(tick); const ms = r.nextAt - now(); if (ms <= 0) { clearInterval(tick); viewDay(); return; } const s = Math.floor(ms / 1000); el.textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }; f(); tick = setInterval(f, 1000); }
  }
  async function viewArchive() {
    clearInterval(tick); app.innerHTML = '<div class="load">よみこみ中…</div>';
    const r = await api('/archive');
    app.innerHTML = `<h2 class="h">過去の問題</h2><div class="arch">${r.days.map((d) => `<button data-day="${esc(d.day)}"><b>${fmtDay(d.day)}</b><span>${d.genres.map(esc).join('・')}</span><em class="${d.solved >= 4 ? 'all' : ''}">${d.solved} / 4</em></button>`).join('')}</div>`;
  }
  async function viewRank(id) {
    clearInterval(tick); app.innerHTML = '<div class="load">よみこみ中…</div>';
    const r = await api('/ranking/' + encodeURIComponent(id));
    app.innerHTML = `<div class="bar"><button class="btn ghost" data-p="${esc(id)}">← もどる</button><b>${esc(r.name)} のランキング</b></div>
      <div class="rank">${r.rows.length ? r.rows.map((x) => `<div class="${x.me ? 'me' : ''}"><i>${x.place}</i><b>${esc(x.name)}</b><span>${fmtMs(x.ms)}</span>${x.wrong ? `<small>ミス ${x.wrong}</small>` : '<small></small>'}</div>`).join('') : '<p class="note">まだだれもクリアしていません</p>'}</div>
      ${r.me.solved && r.me.rank > 20 ? `<p class="note">あなたは ${r.me.rank} 位 (${fmtMs(r.me.ms)})</p>` : ''}<p class="note">はじめて問題を開いてから、正解するまでの時間です (答えを見た人はのぞく)。</p>`;
  }

  // ───────── 盤面 ─────────
  // どの盤面も { el, ctl, answer(), state(), load(s), show(sol), lock() } を返す。変わったら onChange()
  function history(b) { b.hist = []; b.push = () => { b.hist.push(JSON.stringify(b.state())); if (b.hist.length > 300) b.hist.shift(); }; b.undo = () => { const s = b.hist.pop(); if (s) { b.load(JSON.parse(s)); b.onChange(); } }; }
  const cellSize = (cols, extra = 0, max = 52) => Math.max(22, Math.min(max, Math.floor((Math.min(window.innerWidth, 560) - 28 - extra) / cols)));

  // 数字を入れる盤面 (数独・ビルディング・不等号)
  function numberBoard(p) {
    const N = p.n, b = { locked: false }, giv = p.givens || new Array(N * N).fill(0);
    let vals = giv.slice(), memo = new Array(N * N).fill(0), sel = giv.findIndex((v) => !v), memoMode = false;
    history(b);
    const el = document.createElement('div'); el.className = 'board nb nb-' + p.genre;
    const cs = p.genre === 'sudoku' ? cellSize(9, 0, 50) : cellSize(p.genre === 'skyscraper' ? N + 2 : N * 1.5, 0, 60);
    el.style.setProperty('--cs', cs + 'px');
    const cellHtml = (i) => `<div class="c${giv[i] ? ' gv' : ''}" data-i="${i}"></div>`;
    if (p.genre === 'sudoku') {
      el.style.gridTemplateColumns = `repeat(9, var(--cs))`;
      el.innerHTML = Array.from({ length: 81 }, (_, i) => cellHtml(i)).join('');
      el.querySelectorAll('.c').forEach((c, i) => { const x = i % 9, y = (i / 9) | 0; if (x % 3 === 2 && x < 8) c.classList.add('br'); if (y % 3 === 2 && y < 8) c.classList.add('bb'); });
    } else if (p.genre === 'skyscraper') {
      const cl = p.clues, k = (v) => `<div class="cl">${v || ''}</div>`;
      el.style.gridTemplateColumns = `repeat(${N + 2}, var(--cs))`;
      let h = '<div></div>' + cl.top.map(k).join('') + '<div></div>';
      for (let y = 0; y < N; y++) h += k(cl.left[y]) + Array.from({ length: N }, (_, x) => cellHtml(y * N + x)).join('') + k(cl.right[y]);
      h += '<div></div>' + cl.bottom.map(k).join('') + '<div></div>';
      el.innerHTML = h;
    } else {
      const sym = (s, vert) => `<div class="sy${vert ? ' v' : ''}">${s === '<' ? (vert ? '∧' : '<') : s === '>' ? (vert ? '∨' : '>') : ''}</div>`;
      el.style.gridTemplateColumns = Array.from({ length: 2 * N - 1 }, (_, i) => (i % 2 ? 'calc(var(--cs) * .5)' : 'var(--cs)')).join(' ');
      let h = '';
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) { h += cellHtml(y * N + x); if (x < N - 1) h += sym(p.h[y][x]); }
        if (y < N - 1) for (let x = 0; x < N; x++) { h += sym(p.v[y][x], true); if (x < N - 1) h += '<div></div>'; }
      }
      el.innerHTML = h;
    }
    const cells = [...el.querySelectorAll('.c')];
    function conflicts() {
      const bad = new Set();
      const groups = [];
      for (let y = 0; y < N; y++) groups.push(Array.from({ length: N }, (_, x) => y * N + x));
      for (let x = 0; x < N; x++) groups.push(Array.from({ length: N }, (_, y) => y * N + x));
      if (p.genre === 'sudoku') for (let b2 = 0; b2 < 9; b2++) { const g = []; for (let k = 0; k < 9; k++) g.push((((b2 / 3) | 0) * 3 + ((k / 3) | 0)) * 9 + (b2 % 3) * 3 + (k % 3)); groups.push(g); }
      for (const g of groups) { const seen = {}; for (const i of g) if (vals[i]) (seen[vals[i]] = seen[vals[i]] || []).push(i); for (const k in seen) if (seen[k].length > 1) seen[k].forEach((i) => bad.add(i)); }
      if (p.genre === 'futoshiki') {
        for (let y = 0; y < N; y++) for (let x = 0; x < N - 1; x++) { const a = vals[y * N + x], c = vals[y * N + x + 1], s = p.h[y][x]; if (a && c && ((s === '<' && !(a < c)) || (s === '>' && !(a > c)))) { bad.add(y * N + x); bad.add(y * N + x + 1); } }
        for (let y = 0; y < N - 1; y++) for (let x = 0; x < N; x++) { const a = vals[y * N + x], c = vals[(y + 1) * N + x], s = p.v[y][x]; if (a && c && ((s === '<' && !(a < c)) || (s === '>' && !(a > c)))) { bad.add(y * N + x); bad.add((y + 1) * N + x); } }
      }
      return bad;
    }
    function draw() {
      const bad = conflicts(), sv = sel >= 0 ? vals[sel] : 0, sx = sel % N, sy = (sel / N) | 0;
      cells.forEach((c, i) => {
        const x = i % N, y = (i / N) | 0;
        c.classList.toggle('sel', i === sel && !b.locked);
        c.classList.toggle('hl', !b.locked && sel >= 0 && i !== sel && (x === sx || y === sy || (p.genre === 'sudoku' && ((x / 3) | 0) === ((sx / 3) | 0) && ((y / 3) | 0) === ((sy / 3) | 0))));
        c.classList.toggle('same', !b.locked && !!sv && vals[i] === sv && i !== sel);
        c.classList.toggle('bad', bad.has(i));
        if (vals[i]) c.innerHTML = `<span class="v">${vals[i]}</span>`;
        else if (memo[i]) { let h = '<span class="m" style="--mn:' + (N > 6 ? 3 : 3) + '">'; for (let v = 1; v <= N; v++) h += `<i>${memo[i] & (1 << v) ? v : ''}</i>`; c.innerHTML = h + '</span>'; }
        else c.innerHTML = '';
      });
      pad.querySelectorAll('[data-n]').forEach((x) => { const v = +x.dataset.n; x.classList.toggle('done', vals.filter((q) => q === v).length >= N); });
      pad.querySelector('[data-memo]').classList.toggle('on', memoMode);
    }
    function input(v) {
      if (b.locked || sel < 0 || giv[sel]) return;
      b.push();
      if (v === 0) { vals[sel] = 0; memo[sel] = 0; }
      else if (memoMode && !vals[sel]) memo[sel] ^= 1 << v;
      else { vals[sel] = vals[sel] === v ? 0 : v; if (vals[sel]) { // 同じ行・列 (・ブロック) のメモから消す
        const x = sel % N, y = (sel / N) | 0;
        for (let i = 0; i < N * N; i++) { const X = i % N, Y = (i / N) | 0; if (X === x || Y === y || (p.genre === 'sudoku' && ((X / 3) | 0) === ((x / 3) | 0) && ((Y / 3) | 0) === ((y / 3) | 0))) memo[i] &= ~(1 << v); }
      } }
      draw(); b.onChange();
    }
    el.addEventListener('click', (e) => { const c = e.target.closest('.c'); if (!c || b.locked) return; sel = +c.dataset.i; draw(); });
    const pad = document.createElement('div'); pad.className = 'pad';
    pad.innerHTML = Array.from({ length: N }, (_, k) => `<button data-n="${k + 1}">${k + 1}</button>`).join('') + '<button data-n="0" class="x">消す</button><button data-memo class="x">メモ</button>';
    pad.addEventListener('click', (e) => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.memo !== undefined) { memoMode = !memoMode; draw(); return; } input(+t.dataset.n); });
    b.key = (e) => {
      if (/^[1-9]$/.test(e.key) && +e.key <= N) input(+e.key);
      else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') input(0);
      else if (e.key === 'm' || e.key === ' ') { memoMode = !memoMode; draw(); }
      else { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -N, ArrowDown: N }[e.key]; if (d && sel >= 0) { const nx = sel + d; if (nx >= 0 && nx < N * N && !(Math.abs(d) === 1 && ((nx / N) | 0) !== ((sel / N) | 0))) sel = nx; draw(); } else return; }
      e.preventDefault();
    };
    Object.assign(b, { el, ctl: pad, answer: () => vals.slice(), state: () => ({ vals, memo }), load: (s) => { if (s && Array.isArray(s.vals) && s.vals.length === N * N) { vals = s.vals.map((v, i) => giv[i] || (v | 0)); memo = Array.isArray(s.memo) ? s.memo.slice(0, N * N) : memo; } draw(); }, show: (sol) => { vals = sol.slice(); memo.fill(0); draw(); }, lock: () => { b.locked = true; el.classList.add('locked'); pad.hidden = true; draw(); } });
    draw(); return b;
  }

  // バイナリ: タップで ● → ○ → 空
  function binaryBoard(p) {
    const N = p.n, b = { locked: false }, giv = p.givens; let vals = giv.slice();
    history(b);
    const el = document.createElement('div'); el.className = 'board bin'; el.style.setProperty('--cs', cellSize(N, 0, 50) + 'px'); el.style.gridTemplateColumns = `repeat(${N}, var(--cs))`;
    el.innerHTML = vals.map((_, i) => `<div class="c${giv[i] !== -1 ? ' gv' : ''}" data-i="${i}"></div>`).join('');
    const cells = [...el.querySelectorAll('.c')];
    function draw() {
      const bad = new Set();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, v = vals[i]; if (v < 0) continue;
        if (x >= 2 && vals[i - 1] === v && vals[i - 2] === v) [i, i - 1, i - 2].forEach((k) => bad.add(k));
        if (y >= 2 && vals[i - N] === v && vals[i - 2 * N] === v) [i, i - N, i - 2 * N].forEach((k) => bad.add(k));
      }
      for (let k = 0; k < N; k++) for (const v of [0, 1]) {
        const row = Array.from({ length: N }, (_, x) => k * N + x), col = Array.from({ length: N }, (_, y) => y * N + k);
        if (row.filter((i) => vals[i] === v).length > N / 2) row.forEach((i) => vals[i] === v && bad.add(i));
        if (col.filter((i) => vals[i] === v).length > N / 2) col.forEach((i) => vals[i] === v && bad.add(i));
      }
      cells.forEach((c, i) => { c.innerHTML = vals[i] === 1 ? '<span class="dot b"></span>' : vals[i] === 0 ? '<span class="dot w"></span>' : ''; c.classList.toggle('bad', bad.has(i)); });
    }
    el.addEventListener('click', (e) => { const c = e.target.closest('.c'); if (!c || b.locked) return; const i = +c.dataset.i; if (giv[i] !== -1) return; b.push(); vals[i] = vals[i] === -1 ? 1 : vals[i] === 1 ? 0 : -1; draw(); b.onChange(); });
    const ctl = document.createElement('div'); ctl.className = 'hint'; ctl.textContent = 'マスをタップ: ● → ○ → 空';
    Object.assign(b, { el, ctl, answer: () => vals.slice(), state: () => ({ vals }), load: (s) => { if (s && Array.isArray(s.vals) && s.vals.length === N * N) vals = s.vals.map((v, i) => (giv[i] !== -1 ? giv[i] : v === 0 || v === 1 ? v : -1)); draw(); }, show: (sol) => { vals = sol.slice(); draw(); }, lock: () => { b.locked = true; el.classList.add('locked'); ctl.hidden = true; } });
    draw(); return b;
  }

  // お絵かきロジック: 塗る / ✕ をえらんでなぞる (はじめに動いた向きの 1 列だけ)
  function nonogramBoard(p) {
    const W = p.w, H = p.h, b = { locked: false }; let vals = new Array(W * H).fill(0), mode = 1;
    history(b);
    const maxR = Math.max(...p.rows.map((r) => r.length)), maxC = Math.max(...p.cols.map((c) => c.length));
    const cs = cellSize(W + maxR * 0.62, 0, 40);
    const el = document.createElement('div'); el.className = 'board nono'; el.style.setProperty('--cs', cs + 'px');
    el.style.gridTemplateColumns = `auto repeat(${W}, var(--cs))`;
    let h = '<div></div>' + p.cols.map((c, x) => `<div class="cc${x % 5 === 4 && x < W - 1 ? ' br' : ''}" data-cx="${x}">${c.map((v) => `<i>${v}</i>`).join('')}</div>`).join('');
    for (let y = 0; y < H; y++) h += `<div class="rc${y % 5 === 4 && y < H - 1 ? ' bb' : ''}" data-ry="${y}">${p.rows[y].map((v) => `<i>${v}</i>`).join('')}</div>` + Array.from({ length: W }, (_, x) => `<div class="c${x % 5 === 4 && x < W - 1 ? ' br' : ''}${y % 5 === 4 && y < H - 1 ? ' bb' : ''}" data-i="${y * W + x}"></div>`).join('');
    el.innerHTML = h; el.style.setProperty('--ch', maxC);
    const cells = [...el.querySelectorAll('.c')];
    const runs = (a) => { const o = []; let c = 0; for (const v of a) { if (v === 1) c++; else if (c) { o.push(c); c = 0; } } if (c) o.push(c); return o.join(','); };
    function draw() {
      cells.forEach((c, i) => { c.classList.toggle('on', vals[i] === 1); c.classList.toggle('x', vals[i] === 2); });
      el.querySelectorAll('[data-ry]').forEach((r) => { const y = +r.dataset.ry; r.classList.toggle('done', runs(vals.slice(y * W, y * W + W)) === p.rows[y].join(',')); });
      el.querySelectorAll('[data-cx]').forEach((r) => { const x = +r.dataset.cx; r.classList.toggle('done', runs(Array.from({ length: H }, (_, y) => vals[y * W + x])) === p.cols[x].join(',')); });
      ctl.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('on', +x.dataset.mode === mode));
    }
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      const c = e.target.closest('.c'); if (!c || b.locked) return; e.preventDefault();
      const i = +c.dataset.i; b.push(); drag = { i0: i, dir: null, to: vals[i] === mode ? 0 : mode, done: new Set() };
      vals[i] = drag.to; drag.done.add(i); draw();
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return; const t = document.elementFromPoint(e.clientX, e.clientY); const c = t && t.closest && t.closest('.nono .c'); if (!c) return;
      let i = +c.dataset.i; const x0 = drag.i0 % W, y0 = (drag.i0 / W) | 0, x = i % W, y = (i / W) | 0;
      if (!drag.dir && i !== drag.i0) drag.dir = Math.abs(x - x0) >= Math.abs(y - y0) ? 'h' : 'v';
      if (drag.dir === 'h') i = y0 * W + x; else if (drag.dir === 'v') i = y * W + x0;
      // とちゅうも飛ばさず塗る
      const a = drag.dir === 'h' ? [Math.min(x, x0), Math.max(x, x0)] : [Math.min(y, y0), Math.max(y, y0)];
      for (let k = a[0]; k <= a[1]; k++) { const j = drag.dir === 'h' ? y0 * W + k : k * W + x0; if (!drag.done.has(j)) { vals[j] = drag.to; drag.done.add(j); } }
      draw();
    });
    const end = () => { if (drag) { drag = null; b.onChange(); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('pointerleave', end);
    const ctl = document.createElement('div'); ctl.className = 'pad two';
    ctl.innerHTML = '<button data-mode="1">■ 塗る</button><button data-mode="2">✕ 印</button>';
    ctl.addEventListener('click', (e) => { const t = e.target.closest('[data-mode]'); if (t) { mode = +t.dataset.mode; draw(); } });
    Object.assign(b, { el, ctl, answer: () => vals.map((v) => (v === 1 ? 1 : 0)), state: () => ({ vals }), load: (s) => { if (s && Array.isArray(s.vals) && s.vals.length === W * H) vals = s.vals.map((v) => (v === 1 || v === 2 ? v : 0)); draw(); }, show: (sol) => { vals = sol.map((v) => (v ? 1 : 0)); draw(); }, lock: () => { b.locked = true; el.classList.add('locked'); ctl.hidden = true; draw(); } });
    draw(); return b;
  }

  // 四角に切れ: なぞって四角を作る・四角をタップで消す
  function shikakuBoard(p) {
    const W = p.w, H = p.h, b = { locked: false }; let rects = [];
    history(b);
    const cs = cellSize(W, 0, 52);
    const el = document.createElement('div'); el.className = 'board shk'; el.style.setProperty('--cs', cs + 'px'); el.style.gridTemplateColumns = `repeat(${W}, var(--cs))`;
    const num = new Map(p.clues.map((c) => [c.y * W + c.x, c.v]));
    el.innerHTML = Array.from({ length: W * H }, (_, i) => `<div class="c" data-i="${i}">${num.has(i) ? `<b>${num.get(i)}</b>` : ''}</div>`).join('') + '<div class="layer"></div>';
    const layer = $('.layer', el);
    const inR = (r, i) => { const x = i % W, y = (i / W) | 0; return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; };
    const over = (a, c) => a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h;
    const good = (r) => { const ns = [...num.keys()].filter((i) => inR(r, i)); return ns.length === 1 && num.get(ns[0]) === r.w * r.h; };
    const box = (r, cls, label) => `<div class="rc ${cls}" style="left:calc(var(--cs) * ${r.x});top:calc(var(--cs) * ${r.y});width:calc(var(--cs) * ${r.w});height:calc(var(--cs) * ${r.h})">${label ? `<em>${label}</em>` : ''}</div>`;
    let drag = null;
    function draw() { layer.innerHTML = rects.map((r, k) => box(r, (good(r) ? 'ok' : 'ng') + ' h' + (k % 6))).join('') + (drag && drag.r ? box(drag.r, 'pv', `${drag.r.w}×${drag.r.h}=${drag.r.w * drag.r.h}`) : ''); }
    const rectOf = (a, c) => { const x0 = a % W, y0 = (a / W) | 0, x1 = c % W, y1 = (c / W) | 0; return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0) + 1, h: Math.abs(y1 - y0) + 1 }; };
    const cellAt = (e) => { const t = document.elementFromPoint(e.clientX, e.clientY); const c = t && t.closest && t.closest('.shk .c'); return c ? +c.dataset.i : null; };
    el.addEventListener('pointerdown', (e) => { if (b.locked) return; const i = cellAt(e); if (i == null) return; e.preventDefault(); drag = { a: i, c: i, moved: false, r: rectOf(i, i) }; draw(); });
    el.addEventListener('pointermove', (e) => { if (!drag) return; const i = cellAt(e); if (i == null || i === drag.c) return; drag.c = i; drag.moved = true; drag.r = rectOf(drag.a, i); draw(); });
    const end = () => {
      if (!drag) return; const d = drag; drag = null; b.push();
      const hit = rects.findIndex((r) => inR(r, d.a));
      if (!d.moved && hit >= 0) rects.splice(hit, 1);
      else { rects = rects.filter((r) => !over(r, d.r)); rects.push(d.r); }
      draw(); b.onChange();
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    const ctl = document.createElement('div'); ctl.className = 'hint'; ctl.textContent = 'なぞって四角を作る・四角をタップで消す (緑 = 数字と大きさが合っている)';
    const answer = () => { const a = new Array(W * H).fill(-1); rects.forEach((r, k) => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) a[y * W + x] = k; }); return a; };
    Object.assign(b, { el, ctl, answer, state: () => ({ rects }), load: (s) => { if (s && Array.isArray(s.rects)) rects = s.rects.filter((r) => r && r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H).map((r) => ({ x: r.x | 0, y: r.y | 0, w: r.w | 0, h: r.h | 0 })); draw(); },
      show: (sol) => { const m = new Map(); sol.forEach((k, i) => { const x = i % W, y = (i / W) | 0, r = m.get(k) || { x0: x, y0: y, x1: x, y1: y }; r.x0 = Math.min(r.x0, x); r.y0 = Math.min(r.y0, y); r.x1 = Math.max(r.x1, x); r.y1 = Math.max(r.y1, y); m.set(k, r); }); rects = [...m.values()].map((r) => ({ x: r.x0, y: r.y0, w: r.x1 - r.x0 + 1, h: r.y1 - r.y0 + 1 })); draw(); },
      lock: () => { b.locked = true; el.classList.add('locked'); ctl.hidden = true; } });
    draw(); return b;
  }

  // 正直者とうそつき
  function liarBoard(p) {
    const b = { locked: false }; let vals = p.names.map(() => -1);
    history(b);
    const el = document.createElement('div'); el.className = 'board liar';
    el.innerHTML = p.lines.map((l, k) => `<div class="say"><div class="who"><span class="av">${esc(l.who.slice(0, 1))}</span><b>${esc(l.who)}</b></div><p>「${esc(l.text)}」</p>
      <div class="pick" data-k="${k}"><button data-v="1">正直者</button><button data-v="0">うそつき</button></div></div>`).join('');
    function draw() { el.querySelectorAll('.pick').forEach((x) => { const k = +x.dataset.k; x.querySelectorAll('button').forEach((bt) => bt.classList.toggle('on', +bt.dataset.v === vals[k])); }); }
    el.addEventListener('click', (e) => { const t = e.target.closest('.pick button'); if (!t || b.locked) return; const k = +t.closest('.pick').dataset.k, v = +t.dataset.v; b.push(); vals[k] = vals[k] === v ? -1 : v; draw(); b.onChange(); });
    Object.assign(b, { el, ctl: document.createElement('div'), answer: () => vals.slice(), state: () => ({ vals }), load: (s) => { if (s && Array.isArray(s.vals) && s.vals.length === vals.length) vals = s.vals.map((v) => (v === 0 || v === 1 ? v : -1)); draw(); }, show: (sol) => { vals = sol.slice(); draw(); }, lock: () => { b.locked = true; el.classList.add('locked'); } });
    draw(); return b;
  }

  // 推理表: 席ごとに 名前・部活・文房具 をえらぶ。手がかりはタップで線を引ける
  function zebraBoard(p) {
    const N = p.n, b = { locked: false }, cats = [['name', '名前'], ['club', '部活'], ['item', '文房具']];
    let vals = new Array(3 * N).fill(-1), struck = [];
    history(b);
    const el = document.createElement('div'); el.className = 'board zeb';
    el.innerHTML = `<ol class="clues">${p.clues.map((c, k) => `<li data-k="${k}">${esc(c)}</li>`).join('')}</ol>
      <div class="seats"><div class="sh"></div>${Array.from({ length: N }, (_, s) => `<div class="sh">左から ${s + 1}</div>`).join('')}
      ${cats.map(([key, lab], ci) => `<div class="sl">${lab}</div>${Array.from({ length: N }, (_, s) => `<select data-j="${ci * N + s}"><option value="-1">？</option>${p.cats[key].map((v, k) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>`).join('')}`).join('')}</div>`;
    function draw() {
      el.querySelectorAll('select').forEach((s) => { const j = +s.dataset.j; s.value = String(vals[j]); s.disabled = b.locked; const ci = (j / N) | 0, row = vals.slice(ci * N, ci * N + N); s.classList.toggle('bad', vals[j] >= 0 && row.filter((v) => v === vals[j]).length > 1); s.classList.toggle('set', vals[j] >= 0); });
      el.querySelectorAll('.clues li').forEach((li) => li.classList.toggle('off', struck.includes(+li.dataset.k)));
    }
    el.addEventListener('change', (e) => { const s = e.target.closest('select'); if (!s) return; b.push(); vals[+s.dataset.j] = +s.value; draw(); b.onChange(); });
    el.addEventListener('click', (e) => { const li = e.target.closest('.clues li'); if (!li) return; const k = +li.dataset.k; struck = struck.includes(k) ? struck.filter((x) => x !== k) : struck.concat(k); draw(); b.onChange(); });
    const ctl = document.createElement('div'); ctl.className = 'hint'; ctl.textContent = '手がかりはタップで線を引けます (使いおわった印に)';
    Object.assign(b, { el, ctl, answer: () => vals.slice(), state: () => ({ vals, struck }), load: (s) => { if (s && Array.isArray(s.vals) && s.vals.length === 3 * N) vals = s.vals.map((v) => (Number.isInteger(v) && v >= 0 && v < N ? v : -1)); if (s && Array.isArray(s.struck)) struck = s.struck.filter(Number.isInteger); draw(); }, show: (sol) => { vals = sol.slice(); draw(); }, lock: () => { b.locked = true; ctl.hidden = true; draw(); } });
    draw(); return b;
  }
  const BOARDS = { sudoku: numberBoard, skyscraper: numberBoard, futoshiki: numberBoard, binary: binaryBoard, nonogram: nonogramBoard, shikaku: shikakuBoard, liar: liarBoard, zebra: zebraBoard };

  // ───────── 解く画面 ─────────
  let keyFn = null;
  document.addEventListener('keydown', (e) => { if (keyFn && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) keyFn(e); });
  async function viewPlay(id) {
    clearInterval(tick); keyFn = null; app.innerHTML = '<div class="load">よみこみ中…</div>';
    const d = await loadDay(dayOfId(id)); let p = d.puzzles.find((x) => x.id === id);
    if (!p) { app.innerHTML = '<p class="note">問題が見つかりません</p>'; return; }
    if (!p.play.started) { const r = await api('/start', { id }); if (r.now) skew = Date.now() - r.now; p.play = r.play; }
    const b = BOARDS[p.genre](p);
    app.innerHTML = `<div class="bar"><button class="btn ghost" data-day="${esc(d.day)}">← ${esc(fmtDay(d.day))}</button><span class="tm" id="tm">0:00</span></div>
      <section class="ph g-${esc(p.genre)}"><span class="ic">${esc(ICON[p.genre] || '?')}</span><div><small>${p.kind === 'logic' ? '論理パズル' : 'ペンシルパズル'}</small><b>${esc(p.name)}</b></div><button class="btn ghost sm" data-rank="${esc(id)}">🏆 ランキング</button></section>
      <details class="rules" ${store.get('seen-' + p.genre) ? '' : 'open'}><summary>ルール</summary><ul>${p.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>
      <div class="result" id="res" hidden></div>
      <div class="bw" id="bw"></div><div id="ctl"></div>
      <div class="acts" id="acts"><button class="btn ghost" id="undo">↶ もどす</button><button class="btn ghost" id="clear">消す</button><button class="btn pri" id="check">答え合わせ</button></div>
      <p class="giveup"><button id="give">あきらめて答えを見る</button></p>`;
    store.set('seen-' + p.genre, 1);
    $('#bw').append(b.el); $('#ctl').append(b.ctl);
    const saved = store.get(id); b.load(saved || null);
    b.onChange = () => store.set(id, b.state());
    keyFn = (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'z') { b.undo(); e.preventDefault(); return; } b.key && b.key(e); };
    const fresh = JSON.stringify(BOARDS[p.genre](p).state());
    function done() {
      const pl = p.play;
      if (pl.sol) b.show(pl.sol);
      b.lock(); $('#acts').hidden = true; $('.giveup').hidden = true; keyFn = null;
      const res = $('#res'); res.hidden = false;
      res.className = 'result ' + (pl.solved ? 'ok' : 'gv');
      res.innerHTML = pl.solved ? `<b>🎉 クリア！</b><span>${fmtMs(pl.ms)}${pl.rank ? ` ・ ${pl.rank} 位 / ${pl.solvedBy} 人` : ''}${pl.wrong ? ` ・ ミス ${pl.wrong}` : ''}</span>` : '<b>答え</b><span>答えを見たので記録はつきません</span>';
    }
    function clock() { const el = $('#tm'); if (!el) return clearInterval(tick); el.textContent = '⏱ ' + fmtMs(p.play.solved ? p.play.ms : now() - p.play.started); }
    clock(); tick = setInterval(() => { if (p.play.solved || p.play.gaveup) { clock(); clearInterval(tick); } else clock(); }, 1000);
    if (p.play.solved || p.play.gaveup) done();
    $('#undo').onclick = () => b.undo();
    $('#clear').onclick = () => { if (!confirm('盤面をはじめの状態にもどしますか？')) return; b.push(); b.load(JSON.parse(fresh)); b.onChange(); };
    $('#check').onclick = async (ev) => {
      const bt = ev.currentTarget; bt.disabled = true;
      try {
        const r = await api('/check', { id, answer: b.answer() }); p.play = r.play;
        if (r.ok) { done(); if (r.coins) toast(`🪙 共通コイン +${r.coins}`); confetti(); dayCache.clear(); }
        else { toast('まだちがうところがあります'); b.el.classList.remove('shake'); void b.el.offsetWidth; b.el.classList.add('shake'); }
      } catch (e) { toast(e.message); }
      setTimeout(() => (bt.disabled = false), 1200);
    };
    $('#give').onclick = async () => {
      if (!confirm('答えを見ますか？ (この問題の記録・コインはつきません)')) return;
      try { const r = await api('/giveup', { id }); p.play = r.play; done(); dayCache.clear(); } catch (e) { toast(e.message); }
    };
  }
  function confetti() {
    const box = document.createElement('div'); box.className = 'confetti';
    for (let i = 0; i < 40; i++) { const s = document.createElement('i'); s.style.left = Math.random() * 100 + '%'; s.style.animationDelay = Math.random() * 0.4 + 's'; s.style.background = ['#e8751a', '#2f7cf6', '#12a660', '#e5384f', '#b7860b'][i % 5]; box.append(s); }
    document.body.append(box); setTimeout(() => box.remove(), 2200);
  }

  // ───────── 画面の切りかえ ─────────
  async function route() {
    const h = location.hash.replace(/^#/, ''), [a, arg] = h.split('/');
    const tabKey = a === 'archive' ? 'archive' : '';
    document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', (x.dataset.go || '') === tabKey));
    window.scrollTo(0, 0);
    try {
      if (a === 'p' && arg) return await viewPlay(arg);
      if (a === 'rank' && arg) return await viewRank(arg);
      if (a === 'archive') return await viewArchive();
      if (a === 'day' && arg) return await viewDay(arg);
      return await viewDay();
    } catch (e) { app.innerHTML = `<p class="note">${esc(e.message)}</p>`; }
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-p],[data-day],[data-rank],[data-go]'); if (!t || t.closest('.board')) return;
    if (t.dataset.p) location.hash = 'p/' + t.dataset.p;
    else if (t.dataset.day) location.hash = 'day/' + t.dataset.day;
    else if (t.dataset.rank) location.hash = 'rank/' + t.dataset.rank;
    else if (t.dataset.go !== undefined) location.hash = t.dataset.go;
  });
  window.addEventListener('hashchange', route);
  if (window.parent !== window) { const x = $('#exit'); x.hidden = false; x.onclick = () => window.parent.postMessage({ source: 'ippo-pz', type: 'exit' }, location.origin); }
  route();
})();
