// ISE&S — 画面 (今日の問題・過去の問題・順位)。採点はすべてサーバー。文字はエスケープして出す
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const app = $('#app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function api(path, body) {
    const r = await fetch('/api/mc' + path, body ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { if (window.parent !== window) window.parent.postMessage({ source: 'ippo-mc', type: 'login' }, location.origin); throw new Error('ログインしてください'); }
    if (!r.ok) throw new Error(j.error || '通信できませんでした');
    return j;
  }
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2400); }
  function pop(delta) { const el = document.createElement('div'); el.className = 'pop' + (delta < 0 ? ' dn' : ''); el.textContent = typeof delta === 'string' ? delta : (delta > 0 ? '+' : '') + delta; document.body.append(el); setTimeout(() => el.remove(), 1400); }
  const SUBJ = { math: '数学', english: '英語', phys: '物理基礎', chem: '化学基礎', bio: '生物基礎' };
  const fmtDay = (d) => { const [y, m, dd] = d.split('-'); return `${+m}月${+dd}日`; };

  let state = null, timer = null, ctimer = null;
  // 教科ごとのコンテスト (2026-12-11 から): いま開いている教科のタブ
  let tab = (() => { try { return localStorage.getItem('mc_tab') || 'math'; } catch { return 'math'; } })();
  const setTab = (k) => { tab = k; try { localStorage.setItem('mc_tab', k); } catch {} };
  const LV = { '簡単': 1, '簡単め': 2, '普通': 3, '難しい': 4, '難問': 5 };
  const curGroup = (d) => d.groups && (d.groups.find((g) => g.key === tab) || d.groups[0]);
  const allProblems = (d) => (d.groups ? d.groups.flatMap((g) => g.problems) : d.problems);
  const fmtT = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  function meCard(me, nextAt) {
    return `<section class="card me"><div class="r"><small>レーティング</small>${me.rating}</div>
      <div><span class="tt" style="color:${esc(me.title.color)}">${esc(me.title.name)}</span><div class="sub">最高 ${me.peak}・解いた ${me.solved} 問・連続 ${me.streak} 日 (最高 ${me.bestStreak})</div></div>
      ${nextAt ? `<div class="cd">次の問題まで<b id="cd">--:--:--</b></div>` : '<div></div>'}</section>`;
  }
  // 共通コイン (ぶんバト・ブリードモンスターズと同じコイン)
  function coinCard(d) {
    const c = d.coins; if (!c || !d.today) return '';
    return `<section class="card coinbar"><div class="cb1"><span>🪙</span><div><b>今日かせいだ共通コイン <em>+${Number(c.today).toLocaleString()}</em></b><small>持っているコイン ${Number(c.have).toLocaleString()} (ぶんバト・ブリードモンスターズと共通)</small></div></div>
      <p>コンテストの時間中に正解すると <b>点数の${Math.round(c.rate * 100)}%</b>・教科の全問正解で <b>+${Number(c.full)}</b>・その日の${d.groups ? '教科ごとの ' : ''}1〜3 位に <b>+${Number(c.rank[1])} / +${Number(c.rank[2])} / +${Number(c.rank[3])}</b> (次の日に届きます)</p></section>`;
  }
  // コンテストの帯 (参加前・時間中・終わり)
  function contestCard(d) {
    const c = d.contest; if (!c) return '';
    if (d.today && !c.joined) {
      const g = curGroup(d), probs = g ? g.problems : d.problems;
      return `<section class="card lobby"><div class="lt"><span class="live-dot"></span>今日の${g ? esc(g.name) + 'コンテスト' : 'コンテスト'}<small>${fmtDay(d.day)}・参加 ${c.entrants} 人</small></div>
        <div class="plist ${g ? 'five' : ''}">${probs.map((p) => `<div>${p.level ? `<span class="lv l${LV[p.level]}">${esc(p.level)}</span>` : `<span class="sj ${p.subj}">${SUBJ[p.subj]}</span>`}<b>${p.pts}</b><small>点</small></div>`).join('')}</div>
        <div class="lsum">満点 <b>${c.max}</b> 点・持ち時間 <b>${c.minutes}</b> 分 (0 時まで)</div>
        <button class="btn big" type="button" id="join">参加する</button>
        <p class="note">参加すると問題が出て、時計が動きはじめます。時間中に解くと点数が入り、レーティングも動きます。順位は 点の多い順 → 時間 (最後に解いた時刻 + 間違い 1 回につき 5 分) の短い順。</p></section>`;
    }
    if (c.joined && c.live) {
      return `<section class="card cbar live"><div><small>のこり時間</small><b id="cleft">${fmtT(c.endsAt - Date.now())}</b></div>
        <div><small>得点</small><b>${c.score}<i> / ${c.max}</i></b></div><div><small>順位</small><b>${c.place ? c.place + '<i> / ' + c.entrants + '</i>' : '−'}</b></div>
        <button class="btn ghost" type="button" data-st="${esc(d.day)}" data-sg="${esc(c.subj || '')}">順位表</button></section>`;
    }
    if (c.joined) {
      return `<section class="card cbar"><div><small>コンテスト終了</small><b>${c.score}<i> / ${c.max} 点</i></b></div>
        <div><small>順位</small><b>${c.place ? c.place + '<i> / ' + c.entrants + '</i>' : '−'}</b></div><div><small>時間</small><b>${c.score ? fmtT(c.time) : '−'}</b></div>
        <button class="btn ghost" type="button" data-st="${esc(d.day)}" data-sg="${esc(c.subj || '')}">順位表</button></section>`;
    }
    return `<section class="card cbar"><div><small>この日のコンテスト</small><b>${c.entrants}<i> 人が参加</i></b></div><div></div><div></div>
      <button class="btn ghost" type="button" data-st="${esc(d.day)}" data-sg="${esc(c.subj || '')}">順位表</button></section>`;
  }
  function problemCard(p, i) {
    const done = p.solved || p.failed, lives = Array.from({ length: p.maxWrong }, (_, k) => `<i class="${k < p.wrong ? 'x' : ''}"></i>`).join('');
    let body = '';
    if (!done) {
      body = !p.choices
        ? `<form class="ans" data-pid="${esc(p.pid)}"><input inputmode="numeric" autocomplete="off" placeholder="答え (整数)" aria-label="答え"><button class="btn" type="submit">答える</button></form>`
        : `<div class="choices" data-pid="${esc(p.pid)}">${p.choices.map((c, k) => `<button type="button" data-k="${k}"><i>${'ABCD'[k]}</i><span>${esc(c)}</span></button>`).join('')}</div>`;
      body += `<div class="foot"><span>のこり</span><span class="lives">${lives}</span><button class="btn ghost" type="button" data-give="${esc(p.pid)}">あきらめて解説を見る</button></div>`;
    } else {
      const ansText = !p.choices ? String(p.answer) : `${'ABCD'[p.answer]}. ${p.choices[p.answer]}`;
      body = `${p.choices ? `<div class="choices">${p.choices.map((c, k) => `<button type="button" disabled class="${k === p.answer ? 'ok' : ''}"><i>${'ABCD'[k]}</i><span>${esc(c)}</span></button>`).join('')}</div>` : ''}
        <div class="res ${p.solved ? 'ok' : 'ng'}"><b class="h">${p.solved ? '正解' : '不正解'}${p.inContest ? `<span class="pt">+${p.pts} 点</span>` : ''}${p.delta ? `<span class="d ${p.delta > 0 ? 'up' : 'dn'}">${p.delta > 0 ? '+' : ''}${p.delta}</span>` : ''}</b>
        答え: <span class="a">${esc(ansText)}</span><br>${esc(p.explain)}</div>
        <button class="btn ghost solbtn" type="button" data-sol="${esc(p.pid)}">✍️ みんなの解法 (${p.sols})${p.solved ? '・書く' : ''}</button><div class="sols" id="sol-${esc(p.pid)}" hidden></div>`;
    }
    const head = p.level ? `<span class="lv l${LV[p.level]}">${esc(p.level)}</span>${p.subj !== 'math' && p.subj !== 'english' ? `<span class="sj ${p.subj}">${SUBJ[p.subj]}</span>` : ''}` : `<span class="sj ${p.subj}">${SUBJ[p.subj]} ${i + 1}</span>`;
    return `<section class="card pb" id="p-${esc(p.pid)}"><div class="tag">${head}<span class="ptb">${p.pts} 点</span><span class="df">難易度 <b>${p.d}</b></span>
      <span class="st">${p.rated ? `正解 ${p.solvers} / 挑戦 ${p.tried}` : '練習'}</span></div>
      ${p.ref ? `<div class="ref">出典: ${esc(p.ref)} (改題)</div>` : ''}<div class="q">${esc(p.text)}</div>${body}</section>`;
  }
  function renderDay(d) {
    state = d;
    if (d.groups) return renderGroups(d);
    const order = d.problems.slice();
    const subjLine = [...new Set(order.map((p) => SUBJ[p.subj]))].map((n) => `${n} ${order.filter((p) => SUBJ[p.subj] === n).length}`).join('・');
    const locked = order.some((p) => p.locked);
    app.innerHTML = meCard(d.me, d.today && d.nextAt) + coinCard(d) + contestCard(d) + (locked ? '' :
      `<div class="dayhead"><b>${d.today ? '今日の問題' : fmtDay(d.day) + 'の問題'}</b><span>${fmtDay(d.day)}・${subjLine}${d.contest && d.contest.live ? '' : d.today && !d.contest ? '・解くとレーティングが上がる' : '・練習 (レートは変わりません)'}</span></div>` +
      order.map((p) => problemCard(p, order.filter((x) => x.subj === p.subj).indexOf(p))).join('') +
      `<p class="note">選択肢のない問題は整数で答えます (確率は既約分数 m/n の m + n)。どの問題も間違えられるのは ${order[0] ? order[0].maxWrong - 1 : 2} 回まで (3 回目で終わり)。間違えるほどレートの上がり方が小さくなり、あきらめるか 3 回間違えると少し下がります。解いた問題には解法を書けます。</p>`);
    clearInterval(timer); clearInterval(ctimer);
    if (d.today && d.nextAt) { const tick = () => { const el = $('#cd'); if (!el) return clearInterval(timer); const s = Math.max(0, Math.floor((d.nextAt - Date.now()) / 1000)); el.textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':'); if (s <= 0) { clearInterval(timer); load(); } }; tick(); timer = setInterval(tick, 1000); }
    if (d.contest && d.contest.live) { ctimer = setInterval(() => { const el = $('#cleft'); if (!el) return clearInterval(ctimer); const left = d.contest.endsAt - Date.now(); el.textContent = fmtT(left); el.classList.toggle('hurry', left < 5 * 60e3); if (left <= 0) { clearInterval(ctimer); toast('コンテスト終了！'); load(); } }, 500); }
  }
  // 教科ごとのコンテスト: 上に教科のタブ → その教科の参加・帯 → 5 問
  function renderGroups(d) {
    const g = curGroup(d); setTab(g.key);
    const view = { day: d.day, today: d.today, contest: g.contest, problems: g.problems, groups: d.groups };
    const tabs = `<div class="stabs">${d.groups.map((x) => { const c = x.contest; const st = c.live ? '<i class="on">時間中</i>' : c.joined ? `<i>${c.score} 点</i>` : d.today ? '<i>未参加</i>' : ''; return `<button type="button" data-tab="${esc(x.key)}" class="${x.key === g.key ? 'on' : ''}"><b>${esc(x.name)}</b>${st}</button>`; }).join('')}</div>`;
    const locked = g.problems.some((p) => p.locked);
    app.innerHTML = meCard(d.me, d.today && d.nextAt) + coinCard(d) + tabs + contestCard(view) + (locked ? '' :
      `<div class="dayhead"><b>${d.today ? '今日の' : fmtDay(d.day) + 'の'}${esc(g.name)}</b><span>${fmtDay(d.day)}・簡単 → 難問の 5 問${g.contest && g.contest.live ? '' : '・練習 (レートは変わりません)'}</span></div>` +
      g.problems.map((p, i) => problemCard(p, i)).join('') +
      `<p class="note">教科ごとに参加して、それぞれ ${g.contest ? g.contest.minutes : 60} 分。点数は 簡単 100・簡単め 200・普通 300・難しい 400・難問 500。選択肢のない問題は整数で答えます (確率は既約分数 m/n の m + n)。間違えられるのは 2 回まで (3 回目で終わり)。大学入試の過去問をもとに作り直した問題には「出典 (改題)」として大学と年度を書いています (問題文・数値は変えてあります。解説は ISE&S が作ったもので、大学が公表したものではありません)。</p>`);
    clearInterval(timer); clearInterval(ctimer);
    if (d.today && d.nextAt) { const tick = () => { const el = $('#cd'); if (!el) return clearInterval(timer); const s = Math.max(0, Math.floor((d.nextAt - Date.now()) / 1000)); el.textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':'); if (s <= 0) { clearInterval(timer); load(); } }; tick(); timer = setInterval(tick, 1000); }
    if (g.contest && g.contest.live) { ctimer = setInterval(() => { const el = $('#cleft'); if (!el) return clearInterval(ctimer); const left = g.contest.endsAt - Date.now(); el.textContent = fmtT(left); el.classList.toggle('hurry', left < 5 * 60e3); if (left <= 0) { clearInterval(ctimer); toast(g.name + 'のコンテスト終了！'); load(); } }, 500); }
  }
  async function submit(pid, answer, giveup) {
    try {
      const r = await api('/answer', { day: state.day, pid, answer, giveup });
      const card = $('#p-' + CSS.escape(pid));
      if (state.groups) { const g = state.groups.find((x) => x.problems.some((p) => p.pid === pid)); const i = g.problems.findIndex((p) => p.pid === pid); g.problems[i] = r.problem; if (r.contest) g.contest = r.contest; }
      else { const i = state.problems.findIndex((p) => p.pid === pid); state.problems[i] = r.problem; if (r.contest) state.contest = r.contest; }
      state.me = r.me;
      if (r.correct) { if (r.pts) pop('+' + r.pts + ' 点'); else if (r.delta) pop(r.delta); toast((r.delta ? `正解！ レート ${r.delta > 0 ? '+' : ''}${r.delta}` : '正解！') + (r.coins ? ` 🪙 +${r.coins}` : '')); if (r.coins && state && state.coins) { state.coins.today += r.coins; state.coins.have = r.coinsTotal ?? state.coins.have; } }
      else if (r.fail) { if (r.delta) pop(r.delta); toast(giveup ? '解説を見ます' : '不正解 — 答えを見ます'); }
      else { toast(`不正解 (のこり ${r.problem.maxWrong - r.wrong} 回)`); card && card.classList.remove('flash-ng'); card && void card.offsetWidth; card && card.classList.add('flash-ng'); }
      const y = window.scrollY; renderDay(state); window.scrollTo(0, y);
      const nc = $('#p-' + CSS.escape(pid)); if (nc && r.correct) nc.classList.add('flash-ok');
      if (!r.correct && !r.fail && nc) { const inp = nc.querySelector('input'); if (inp) inp.focus(); }
    } catch (e) { toast(e.message); }
  }
  // ===== みんなの解法 =====
  const fmtAt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  // ===== 手書きシート (解法を指・ペンで書く。線のデータで保存して、見るときに描き直す) =====
  const SH_W = 1000, SH_COL = ['#ffffff', '#1f2430', '#1c7ed6', '#e03131', '#2f9e44', '#f08c00'], SH_WID = [3, 6, 12, 44];
  function drawSheet(cv, d, grid = true) { // d = { h, s: [[色, 太さ, x0, y0, dx, dy, ...]] }
    const r = cv.width / SH_W, g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    if (grid) { g.strokeStyle = '#e7eefb'; g.lineWidth = 1; for (let x = 40; x < SH_W; x += 40) { g.beginPath(); g.moveTo(x * r, 0); g.lineTo(x * r, cv.height); g.stroke(); } for (let y = 40; y < d.h; y += 40) { g.beginPath(); g.moveTo(0, y * r); g.lineTo(cv.width, y * r); g.stroke(); } }
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const st of d.s) drawStroke(g, st, r, grid);
  }
  function drawStroke(g, st, r, grid) {
    g.strokeStyle = SH_COL[st[0]]; g.lineWidth = SH_WID[st[1]] * r;
    if (st[0] === 0) { g.globalCompositeOperation = 'destination-out'; } // 消しゴム: 線を消す (方眼はあとで下に描き直す)
    g.beginPath(); let x = st[2], y = st[3]; g.moveTo(x * r, y * r);
    if (st.length === 4) g.lineTo(x * r + 0.01, y * r);
    for (let i = 4; i < st.length; i += 2) { x += st[i]; y += st[i + 1]; g.lineTo(x * r, y * r); }
    g.stroke(); g.globalCompositeOperation = 'source-over';
  }
  // 見るとき: 線だけの層と、方眼の層を重ねる (消しゴムで方眼まで消えないように)
  function paintSheet(wrap, d) {
    wrap.innerHTML = '<canvas class="sh-bg"></canvas><canvas class="sh-ink"></canvas>';
    const [bg, ink] = wrap.querySelectorAll('canvas'), w = Math.max(280, wrap.clientWidth || 600), dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [bg, ink]) { c.width = Math.round(w * dpr); c.height = Math.round(w * dpr * d.h / SH_W); c.style.height = (w * d.h / SH_W) + 'px'; }
    drawSheet(bg, { h: d.h, s: [] });
    const g = ink.getContext('2d'), r = ink.width / SH_W; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const st of d.s) drawStroke(g, st, r);
  }
  function sheetEditor(host, init) {
    let d = init ? JSON.parse(JSON.stringify(init)) : { h: 1400, s: [] }, col = 1, wid = 1, cur = null;
    host.innerHTML = `<div class="sh-tools">${SH_COL.slice(1).map((c, i) => `<button type="button" class="sh-c${i + 1 === col ? ' on' : ''}" data-col="${i + 1}" style="--c:${c}" aria-label="色"></button>`).join('')}
      <button type="button" class="sh-t" data-col="0" title="消しゴム">🧽</button><span class="sh-sep"></span>
      ${['細', '中', '太'].map((n, i) => `<button type="button" class="sh-t${i === wid ? ' on' : ''}" data-wid="${i}">${n}</button>`).join('')}<span class="sh-sep"></span>
      <button type="button" class="sh-t" data-sh="undo" title="ひとつもどす">↶</button><button type="button" class="sh-t" data-sh="clear">全消し</button><button type="button" class="sh-t" data-sh="more">＋ 下にのばす</button></div>
      <div class="sh-wrap sh-edit"></div><small class="sh-note">指かペンで書けます (スクロールは枠の外で)。方眼は表示だけです</small>`;
    const wrap = host.querySelector('.sh-wrap');
    const paint = () => paintSheet(wrap, d), ink = () => wrap.querySelector('.sh-ink');
    paint();
    host.querySelector('.sh-tools').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.col != null) { col = Number(b.dataset.col); host.querySelectorAll('[data-col]').forEach((x) => x.classList.toggle('on', x === b)); }
      if (b.dataset.wid != null) { wid = Number(b.dataset.wid); host.querySelectorAll('[data-wid]').forEach((x) => x.classList.toggle('on', x === b)); }
      if (b.dataset.sh === 'undo') { d.s.pop(); paint(); }
      if (b.dataset.sh === 'clear' && d.s.length && confirm('シートを全部消しますか？')) { d.s = []; paint(); }
      if (b.dataset.sh === 'more') { if (d.h >= 4000) return toast('これ以上はのばせません'); d.h = Math.min(4000, d.h + 600); paint(); }
    });
    const pos = (e) => { const c = ink(), rc = c.getBoundingClientRect(); return [Math.max(0, Math.min(SH_W, Math.round((e.clientX - rc.left) / rc.width * SH_W))), Math.max(0, Math.min(d.h, Math.round((e.clientY - rc.top) / rc.height * d.h)))]; };
    let last = null;
    wrap.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; e.preventDefault(); wrap.setPointerCapture(e.pointerId);
      const [x, y] = pos(e); cur = [col, col === 0 ? 3 : wid, x, y]; last = [x, y];
      const g = ink().getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round'; drawStroke(g, cur, ink().width / SH_W);
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!cur) return; e.preventDefault();
      const [x, y] = pos(e); if (Math.abs(x - last[0]) + Math.abs(y - last[1]) < 3) return;
      const g = ink().getContext('2d'), r = ink().width / SH_W; g.lineCap = 'round';
      if (cur[0] === 0) g.globalCompositeOperation = 'destination-out';
      g.strokeStyle = SH_COL[cur[0]]; g.lineWidth = SH_WID[cur[1]] * r; g.beginPath(); g.moveTo(last[0] * r, last[1] * r); g.lineTo(x * r, y * r); g.stroke(); g.globalCompositeOperation = 'source-over';
      cur.push(x - last[0], y - last[1]); last = [x, y];
    });
    const up = () => { if (cur) { d.s.push(cur); cur = null; } };
    wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
    let rw = 0; window.addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(() => host.isConnected && paint(), 200); });
    return { get: () => (d.s.length ? { h: d.h, s: d.s } : null) };
  }
  const editors = new Map(); // pid → 手書きシートの編集
  async function openSols(pid, force) {
    const box = $('#sol-' + CSS.escape(pid)); if (!box) return;
    if (!box.hidden && !force) { box.hidden = true; return; }
    box.hidden = false; box.innerHTML = '<p class="empty sm">読みこみ中…</p>';
    try { renderSols(box, await api('/solutions/' + encodeURIComponent(pid))); } catch (e) { box.innerHTML = `<p class="empty sm">${esc(e.message)}</p>`; }
  }
  function renderSols(box, d) {
    const mine = d.mine;
    box.innerHTML = (d.canWrite ? `<form class="solform" data-pid="${esc(d.pid)}"><b>${mine ? '自分の解法を書きなおす' : '解法を書く'}</b>
        <textarea maxlength="4000" rows="6" placeholder="考え方・式・ポイントを書いて貼れます (10〜4000 文字・手書きシートだけでもOK)。数式は x^2、√、≡ などで"></textarea>
        <button type="button" class="btn ghost sh-open" data-sheet-open>📝 手書きシートに書く${mine && mine.sheet ? ' (保存したシートを開く)' : ''}</button><div class="sh-host" hidden></div>
        <div class="sf"><small class="cnt">0 / 4000</small><button class="btn" type="submit">${mine ? '更新する' : '投稿する'}</button></div></form>` : '<p class="note">解法を書けるのは、この問題を正解した人です。</p>') +
      (d.solutions.length ? d.solutions.map((s) => `<article class="sol" data-id="${s.id}"><header><b>${esc(s.name)}</b><small>${fmtAt(s.at)}${s.edited ? '・編集済み' : ''}</small>
        <button type="button" class="lk ${s.liked ? 'on' : ''}" data-like="${s.id}" ${s.mine ? 'disabled' : ''}>♥ <span>${s.likes}</span></button>${s.mine ? `<button type="button" class="del" data-del="${s.id}">消す</button>` : ''}</header>
        ${s.body ? `<div class="sb">${esc(s.body)}</div>` : ''}${s.sheet ? `<div class="sh-view" data-sheet="${s.id}"><button type="button" class="btn ghost" data-sheet-load="${s.id}">📝 手書きシートを見る</button></div>` : ''}</article>`).join('') : '<p class="empty sm">まだ解法がありません。最初に書いてみましょう</p>');
    const ta = box.querySelector('textarea');
    editors.delete(d.pid);
    const so = box.querySelector('[data-sheet-open]');
    if (so) so.onclick = async () => {
      const host = box.querySelector('.sh-host'); so.hidden = true; host.hidden = false;
      let init = null; if (mine && mine.sheet) { try { init = await (await fetch('/api/mc/solutions/' + mine.id + '/sheet', { credentials: 'same-origin' })).json(); } catch {} }
      editors.set(d.pid, sheetEditor(host, init && init.s ? init : null));
    };
    if (ta) { if (mine) ta.value = mine.body; const c = box.querySelector('.cnt'); const up = () => (c.textContent = `${ta.value.length} / 4000`); ta.oninput = up; up(); }
  }
  app.addEventListener('submit', async (e) => {
    const sf = e.target.closest('form.solform');
    if (sf) {
      e.preventDefault(); const ta = sf.querySelector('textarea'), btn = sf.querySelector('button');
      btn.disabled = true;
      const ed = editors.get(sf.dataset.pid); // シートを開かなかったら送らない (前のシートのまま)
      try { await api('/solutions', ed ? { pid: sf.dataset.pid, body: ta.value, sheet: ed.get() } : { pid: sf.dataset.pid, body: ta.value }); toast('解法を投稿しました'); const p = allProblems(state).find((x) => x.pid === sf.dataset.pid); await openSols(sf.dataset.pid, true); if (p) { const n = $('#sol-' + CSS.escape(p.pid)).querySelectorAll('.sol').length; p.sols = n; const b = $(`[data-sol="${CSS.escape(p.pid)}"]`); if (b) b.textContent = `✍️ みんなの解法 (${n})・書く`; } }
      catch (er) { toast(er.message); } finally { btn.disabled = false; }
      return;
    }
    const f = e.target.closest('form.ans'); if (!f) return; e.preventDefault(); const v = f.querySelector('input').value.trim(); if (!v) return toast('答えを入れてください'); submit(f.dataset.pid, v);
  });
  app.addEventListener('click', async (e) => {
    const c = e.target.closest('.choices[data-pid] button[data-k]'); if (c) return submit(c.parentNode.dataset.pid, Number(c.dataset.k));
    const tb = e.target.closest('[data-tab]'); if (tb) { setTab(tb.dataset.tab); renderDay(state); return; }
    const g = e.target.closest('[data-give]'); const gc = state && state.groups ? (state.groups.find((x) => x.problems.some((p) => g && p.pid === g.dataset.give)) || {}).contest : state && state.contest;
    if (g) { if (confirm(gc && gc.live ? 'あきらめますか？ (この問題の点数はもらえず、レーティングが少し下がります)' : state.today && !gc ? 'あきらめますか？ (レーティングが少し下がります)' : '答えと解説を見ますか？')) submit(g.dataset.give, null, true); return; }
    if (e.target.closest('#join')) { try { const r = await api('/join', { subj: tab }); toast('スタート！ がんばって'); renderDay(r); window.scrollTo(0, 0); } catch (er) { toast(er.message); } return; }
    const st = e.target.closest('[data-st]'); if (st) { location.hash = 'standings/' + st.dataset.st + (st.dataset.sg ? '/' + st.dataset.sg : ''); return; }
    const so = e.target.closest('[data-sol]'); if (so) return openSols(so.dataset.sol);
    const sl = e.target.closest('[data-sheet-load]');
    if (sl) { const v = sl.closest('.sh-view'); sl.disabled = true; try { const r = await fetch('/api/mc/solutions/' + encodeURIComponent(sl.dataset.sheetLoad) + '/sheet', { credentials: 'same-origin' }); const d = await r.json(); if (!r.ok) throw new Error(d.error || '読みこめませんでした'); v.classList.add('sh-wrap'); paintSheet(v, d); } catch (er) { toast(er.message); sl.disabled = false; } return; }
    const lk = e.target.closest('[data-like]'); if (lk) { try { const r = await api('/solutions/' + lk.dataset.like + '/like', {}); lk.classList.toggle('on', r.liked); lk.querySelector('span').textContent = r.likes; } catch (er) { toast(er.message); } return; }
    const dl = e.target.closest('[data-del]'); if (dl) { if (!confirm('この解法を消しますか？')) return; try { await api('/solutions/' + dl.dataset.del + '/delete', {}); toast('消しました'); const box = dl.closest('.sols'); openSols(box.id.slice(4), true); } catch (er) { toast(er.message); } return; }
    const sx = e.target.closest('[data-sttab]'); if (sx) { const day = (location.hash.split('/')[1]) || ''; location.hash = 'standings/' + day + '/' + sx.dataset.sttab; return; }
    const d = e.target.closest('[data-day]'); if (d) location.hash = 'day/' + d.dataset.day;
  });
  async function viewStandings(day, subj) {
    app.innerHTML = '<p class="empty">読みこみ中…</p>';
    if (!day) { const t = await api('/today'); day = t.day; }
    const d = await api('/standings/' + encodeURIComponent(day) + '?subj=' + encodeURIComponent(subj || tab));
    if (d.subj) setTab(d.subj);
    const gname = d.groups ? (d.groups.find((x) => x.key === d.subj) || {}).name : '';
    const cell = (c, p) => !c ? '<td class="c"></td>' : c.s ? `<td class="c ok"><b>${c.pts}</b><small>${fmtT(c.t)}${c.w ? `<i>(${c.w})</i>` : ''}</small></td>` : `<td class="c ng">${c.f ? '×' : ''}${c.w ? `<small>(${c.w})</small>` : ''}</td>`;
    app.innerHTML = (d.groups ? `<div class="stabs">${d.groups.map((x) => `<button type="button" data-sttab="${esc(x.key)}" class="${x.key === d.subj ? 'on' : ''}"><b>${esc(x.name)}</b></button>`).join('')}</div>` : '') +
      `<div class="dayhead"><b>${d.today ? '今日' : fmtDay(d.day)}の${gname ? esc(gname) : ''}順位表</b><span>${d.rows.length} 人・満点 ${d.max} 点${d.me ? `・あなたは ${d.me.score ? d.me.place + ' 位' : 'まだ 0 点'}` : ''}</span></div>
      <div class="stwrap"><table class="stand"><thead><tr><th>順位</th><th class="nm">名前</th><th>得点</th>${d.problems.map((p, i) => `<th>${p.level ? `<span class="lv l${LV[p.level]}">${esc(p.level)}</span>` : `<span class="sj ${p.subj}">${SUBJ[p.subj].slice(0, 2)}</span>`}<small>${p.pts}</small></th>`).join('')}</tr></thead>
      <tbody>${d.rows.map((r) => `<tr class="${r.me ? 'mine' : ''}"><td class="pl ${r.score ? "p" + r.place : ""}">${r.score ? r.place : '−'}</td><td class="nm">${esc(r.name)}${r.running ? ' <span class="live-dot"></span>' : ''}</td><td class="sc"><b>${r.score}</b><small>${r.score ? fmtT(r.time) : ''}</small></td>${r.cells.map(cell).join('')}</tr>`).join('') || `<tr><td colspan="${3 + d.problems.length}" class="empty">まだだれも参加していません</td></tr>`}</tbody></table></div>
      <p class="note">得点の下は時間 (参加してから最後に解くまで + 間違い 1 回につき 5 分)。( ) は間違えた回数。● は時間中の人。</p>`;
  }
  async function viewArchive() {
    app.innerHTML = '<p class="empty">読みこみ中…</p>';
    const { days } = await api('/archive');
    app.innerHTML = `<div class="dayhead"><b>過去の問題</b><span>練習できます (レートは変わりません)</span></div><div class="list">${days.map((d) => `<button class="row" data-day="${esc(d.day)}"><span><b>${fmtDay(d.day)}</b>${d.today ? ' <small>今日</small>' : ''}<br><small>${d.done}/${d.total} 問 終わり</small></span><span class="dots">${Array.from({ length: d.total }, (_, k) => `<i class="${k < d.solved ? 's' : ''}"></i>`).join('')}</span><span class="dl" style="color:${d.delta > 0 ? 'var(--green)' : d.delta < 0 ? 'var(--red)' : 'var(--mu)'}">${d.delta > 0 ? '+' : ''}${d.delta || '−'}</span></button>`).join('')}</div>`;
  }
  async function viewRanking() {
    app.innerHTML = '<p class="empty">読みこみ中…</p>';
    const d = await api('/ranking');
    app.innerHTML = meCard(d.me) + `<div class="dayhead"><b>レーティング順位</b><span>${d.me.place ? `あなたは ${d.me.place} 位` : 'まだ順位がありません (今日の問題を解くと入ります)'}</span></div>
      <div class="list">${d.ranking.map((r) => `<div class="rk ${r.me ? 'me' : ''} p${r.place}"><span class="pl">${r.place}</span><span class="nm">${esc(r.name)}<small>${esc(r.title.name)}・${r.solved} 問・最高 ${r.peak}</small></span><b style="color:${esc(r.title.color)}">${r.rating}</b></div>`).join('') || '<p class="empty">まだだれもいません</p>'}</div>`;
  }
  async function load() {
    const h = location.hash.replace('#', '');
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.go === (h.startsWith('day/') ? 'archive' : h.startsWith('standings') ? 'standings' : h || 'today')));
    try {
      if (h === 'archive') return await viewArchive();
      if (h === 'ranking') return await viewRanking();
      if (h.startsWith('standings')) return await viewStandings(h.split('/')[1], h.split('/')[2]);
      app.innerHTML = '<p class="empty">読みこみ中…</p>';
      const d = h.startsWith('day/') ? await api('/day/' + encodeURIComponent(h.slice(4))) : await api('/today');
      renderDay(d);
    } catch (e) { app.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
  }
  document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => { location.hash = b.dataset.go === 'today' ? '' : b.dataset.go; if (b.dataset.go === 'today') load(); }));
  window.addEventListener('hashchange', load);
  if (window.parent !== window) { const x = $('#exit'); x.hidden = false; x.onclick = () => window.parent.postMessage({ source: 'ippo-mc', type: 'exit' }, location.origin); }
  load();
})();
