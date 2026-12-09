// 数理チャレンジ — 画面 (今日の問題・過去の問題・順位)。採点はすべてサーバー。文字はエスケープして出す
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
  function pop(delta) { const el = document.createElement('div'); el.className = 'pop' + (delta < 0 ? ' dn' : ''); el.textContent = (delta > 0 ? '+' : '') + delta; document.body.append(el); setTimeout(() => el.remove(), 1400); }
  const SUBJ = { math: '数学', english: '英語', phys: '物理基礎', chem: '化学基礎', bio: '生物基礎' };
  const fmtDay = (d) => { const [y, m, dd] = d.split('-'); return `${+m}月${+dd}日`; };

  let state = null, timer = null;
  function meCard(me, nextAt) {
    return `<section class="card me"><div class="r"><small>レーティング</small>${me.rating}</div>
      <div><span class="tt" style="color:${esc(me.title.color)}">${esc(me.title.name)}</span><div class="sub">最高 ${me.peak}・解いた ${me.solved} 問・連続 ${me.streak} 日 (最高 ${me.bestStreak})</div></div>
      ${nextAt ? `<div class="cd">次の問題まで<b id="cd">--:--:--</b></div>` : '<div></div>'}</section>`;
  }
  function problemCard(p, i, day) {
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
        <div class="res ${p.solved ? 'ok' : 'ng'}"><b class="h">${p.solved ? '正解' : '不正解'}${p.rated && p.delta ? `<span class="d ${p.delta > 0 ? 'up' : 'dn'}">${p.delta > 0 ? '+' : ''}${p.delta}</span>` : ''}</b>
        答え: <span class="a">${esc(ansText)}</span><br>${esc(p.explain)}</div>`;
    }
    return `<section class="card pb" id="p-${esc(p.pid)}"><div class="tag"><span class="sj ${p.subj}">${SUBJ[p.subj]} ${i + 1}</span><span class="df">難易度 <b>${p.d}</b></span>
      <span class="st">${p.rated ? `正解 ${p.solvers} / 挑戦 ${p.tried}` : '練習 (レートは変わりません)'}</span></div>
      <div class="q">${esc(p.text)}</div>${body}</section>`;
  }
  function renderDay(d) {
    state = d;
    const order = d.problems.slice().sort((a, b) => (a.subj === b.subj ? a.d - b.d : a.subj === 'math' ? -1 : 1));
    app.innerHTML = meCard(d.me, d.today && d.nextAt) +
      `<div class="dayhead"><b>${d.today ? '今日の問題' : fmtDay(d.day) + 'の問題'}</b><span>${fmtDay(d.day)}・${[...new Set(order.map((p) => SUBJ[p.subj]))].map((n) => `${n} ${order.filter((p) => SUBJ[p.subj] === n).length} 問`).join('・')}${d.today ? '・解くとレーティングが上がる' : ''}</span></div>` +
      order.map((p, i) => problemCard(p, order.filter((x) => x.subj === p.subj).indexOf(p), d.day)).join('') +
      `<p class="note">選択肢のない問題は整数で答えます (確率は既約分数 m/n の m + n)。どの問題も間違えられるのは ${d.problems[0] ? d.problems[0].maxWrong - 1 : 2} 回まで (3 回目で終わり)。間違えるほど上がり方が小さくなり、あきらめるか 3 回間違えると少し下がります。前の日の問題は練習で、レーティングは変わりません。</p>`;
    clearInterval(timer);
    if (d.today && d.nextAt) { const tick = () => { const el = $('#cd'); if (!el) return clearInterval(timer); const s = Math.max(0, Math.floor((d.nextAt - Date.now()) / 1000)); el.textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':'); if (s <= 0) { clearInterval(timer); load(); } }; tick(); timer = setInterval(tick, 1000); }
  }
  async function submit(pid, answer, giveup) {
    try {
      const r = await api('/answer', { day: state.day, pid, answer, giveup });
      const card = $('#p-' + CSS.escape(pid));
      const i = state.problems.findIndex((p) => p.pid === pid); state.problems[i] = r.problem; state.me = r.me;
      if (r.correct) { if (r.delta) pop(r.delta); toast('正解！'); }
      else if (r.fail) { if (r.delta) pop(r.delta); toast(giveup ? '解説を見ます' : '不正解 — 答えを見ます'); }
      else { toast(`不正解 (のこり ${r.problem.maxWrong - r.wrong} 回)`); card && card.classList.remove('flash-ng'); card && void card.offsetWidth; card && card.classList.add('flash-ng'); }
      const y = window.scrollY; renderDay(state); window.scrollTo(0, y);
      const nc = $('#p-' + CSS.escape(pid)); if (nc && r.correct) nc.classList.add('flash-ok');
      if (!r.correct && !r.fail && nc) { const inp = nc.querySelector('input'); if (inp) inp.focus(); }
    } catch (e) { toast(e.message); }
  }
  app.addEventListener('submit', (e) => { const f = e.target.closest('form.ans'); if (!f) return; e.preventDefault(); const v = f.querySelector('input').value.trim(); if (!v) return toast('答えを入れてください'); submit(f.dataset.pid, v); });
  app.addEventListener('click', (e) => {
    const c = e.target.closest('.choices[data-pid] button[data-k]'); if (c) return submit(c.parentNode.dataset.pid, Number(c.dataset.k));
    const g = e.target.closest('[data-give]'); if (g) { if (confirm(state.today ? 'あきらめますか？ (今日の問題なのでレーティングが少し下がります)' : '答えと解説を見ますか？')) submit(g.dataset.give, null, true); return; }
    const d = e.target.closest('[data-day]'); if (d) location.hash = 'day/' + d.dataset.day;
  });

  async function viewArchive() {
    app.innerHTML = '<p class="empty">読みこみ中…</p>';
    const { days } = await api('/archive');
    app.innerHTML = `<div class="dayhead"><b>過去の問題</b><span>練習できます (レートは変わりません)</span></div><div class="list">${days.map((d) => `<button class="row" data-day="${esc(d.day)}"><span><b>${fmtDay(d.day)}</b>${d.today ? ' <small>今日</small>' : ''}<br><small>${d.done}/4 問 終わり</small></span><span class="dots">${[0, 1, 2, 3].map((k) => `<i class="${k < d.solved ? 's' : ''}"></i>`).join('')}</span><span class="dl" style="color:${d.delta > 0 ? 'var(--green)' : d.delta < 0 ? 'var(--red)' : 'var(--mu)'}">${d.delta > 0 ? '+' : ''}${d.delta || '−'}</span></button>`).join('')}</div>`;
  }
  async function viewRanking() {
    app.innerHTML = '<p class="empty">読みこみ中…</p>';
    const d = await api('/ranking');
    app.innerHTML = meCard(d.me) + `<div class="dayhead"><b>レーティング順位</b><span>${d.me.place ? `あなたは ${d.me.place} 位` : 'まだ順位がありません (今日の問題を解くと入ります)'}</span></div>
      <div class="list">${d.ranking.map((r) => `<div class="rk ${r.me ? 'me' : ''} p${r.place}"><span class="pl">${r.place}</span><span class="nm">${esc(r.name)}<small>${esc(r.title.name)}・${r.solved} 問・最高 ${r.peak}</small></span><b style="color:${esc(r.title.color)}">${r.rating}</b></div>`).join('') || '<p class="empty">まだだれもいません</p>'}</div>`;
  }
  async function load() {
    const h = location.hash.replace('#', '');
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.go === (h.startsWith('day/') ? 'archive' : h || 'today')));
    try {
      if (h === 'archive') return await viewArchive();
      if (h === 'ranking') return await viewRanking();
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
