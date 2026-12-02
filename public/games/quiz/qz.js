// =====================================================================
// 早押しクイズ「ハヤオシ」(ブラウザ側): ホーム (ランク・ランキング) → 相手さがし → 早押し → 結果
//   ・問題文はサーバーが 1 文字ずつ送ってくる。押す: ボタン / スペースキー
//   ・押したら、答えの読みを 1 文字ずつ 4 つの候補からえらぶ (キーボードは 1〜4)
//   ・文字はすべて textContent で出す
// =====================================================================
(() => {
  const $ = (s) => document.querySelector(s), app = $('#app');
  const E = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const TIERS = ['C', 'B', 'A', 'S', 'SS', 'X'];
  const post = (type) => parent.postMessage({ source: 'ippo-quiz', type }, location.origin);
  if (parent !== window) { const b = $('#exit'); b.hidden = false; b.onclick = () => post('exit'); }
  async function api(p) { const r = await fetch('/api/quiz' + p, { credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'エラー'); e.status = r.status; throw e; } return j; }
  let ws = null, me = null, game = null;
  const badge = (tier, big) => { const b = E('div', 'badge t-' + tier, tier); if (!big) Object.assign(b.style, { width: '30px', height: '30px', fontSize: '14px', borderRadius: '8px' }); return b; };
  const rankLine = (r) => (r.tier === 5 ? `レート ${r.rate}` : `${r.pts} / 100 pt`);

  // ---------- ホーム ----------
  async function home() {
    game = null; app.textContent = '';
    let r; try { r = await api('/me'); me = r.me; } catch (e) { app.append(E('div', 'card', e.status === 401 ? 'ログインすると遊べます' : e.status === 403 ? '早押しクイズはただいまテスト中です' : 'よみこめませんでした')); if (e.status === 401) { const b = E('button', 'big', 'ログインする'); b.onclick = () => post('login'); app.append(b); } return; }
    const c = E('div', 'card'), rk = E('div', 'rank'), info = E('div', 'info');
    info.append(E('b', null, `ランク ${me.tierName}`), E('small', null, me.tier === 5 ? `レート戦 · 最高 ${me.peak || me.rate}` : `1 位 +40 · 2 位 +15 · 3 位 −10 · 4 位 −20 (100 で昇格)`));
    if (me.tier < 5) { const bar = E('div', 'bar'), i = E('i'); i.style.width = me.pts + '%'; bar.append(i); info.append(bar, E('small', null, rankLine(me))); } else info.append(E('div', null, `レート ${me.rate}`));
    rk.append(badge(me.tierName, true), info); c.append(rk);
    const ld = E('div', 'ladder'); TIERS.forEach((t, i) => { const s = E('span', i <= me.tier ? 'on t-' + t : '', t); ld.append(s); }); c.append(ld); app.append(c);
    const go = E('button', 'big', '対戦する'); go.onclick = queue; app.append(go);
    const st = E('div', 'card'); st.append(E('h3', null, 'きろく')); const g = E('div', 'stats');
    for (const [v, l] of [[me.matches, '対戦'], [me.wins, '1 位'], [me.correct, '正解'], [me.matches ? Math.round(me.correct / Math.max(1, me.correct + me.wrong) * 100) + '%' : '—', '正答率']]) { const d = E('div'); d.append(E('b', null, String(v)), E('small', null, l)); g.append(d); }
    st.append(g); st.style.marginTop = '12px'; app.append(st);
    const how = E('div', 'card'); how.append(E('h3', null, 'あそびかた'), E('p', 'howto', `最大 4 人で 10 問の早押し。問題文が 1 文字ずつ出るので、わかったら「押す」(スペースキー)。押した人は、答えの読みを 1 文字ずつ 4 つの候補からえらぶ (キー 1〜4)。正解 +1・まちがい −1 (その問題はもう押せない)。人が足りないときは CPU が入ります。問題は ${r.questions} 問 (一般教養から少し専門的なものまで)。ランクは C → B → A → S → SS → X、X からはレート戦`)); app.append(how);
    try { const rr = await api('/ranking'); const rc = E('div', 'card'); rc.append(E('h3', null, 'ランキング'));
      if (!rr.ranking.length) rc.append(E('p', 'howto', 'まだだれも対戦していません'));
      for (const x of rr.ranking.slice(0, 20)) { const row = E('div', 'rk'); row.append(E('span', 'n', String(x.place)), E('span', 'nm', x.name), E('span', 'tb t-' + x.tierName, x.tierName), E('span', null, x.tier === 5 ? String(x.rate) : `${x.pts}pt`)); rc.append(row); }
      app.append(rc); } catch {}
  }
  // ---------- 接続・相手さがし ----------
  function connect(then) {
    if (ws && ws.readyState === 1) return then();
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/qz`);
    ws.onopen = then; ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } onMsg(m); };
    ws.onclose = (e) => { if (game && !game.over) { app.textContent = ''; app.append(E('div', 'card', e.code === 4000 ? 'ほかの画面で開きました' : '接続が切れました')); const b = E('button', 'big', 'ホームへ'); b.onclick = home; app.append(b); game = null; } ws = null; };
  }
  const sendWs = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  function queue() {
    app.textContent = ''; const w = E('div', 'wait'); w.append(E('div', 'spin'), E('b', null, '対戦相手をさがしています…'), E('p', 'howto', 'しばらくして集まらなければ CPU が入ります')); const n = E('p', 'howto'); n.id = 'qn'; w.append(n);
    const cancel = E('button', 'sub', 'やめる'); cancel.onclick = () => { sendWs({ t: 'cancel' }); home(); }; w.append(cancel); app.append(w);
    connect(() => sendWs({ t: 'queue' }));
  }
  // ---------- 対戦 ----------
  function onMsg(m) {
    if (m.t === 'queued') { const n = $('#qn'); if (n) n.textContent = `いま ${m.n} 人`; return; }
    if (m.t === 'start') { game = { you: m.you, players: m.players, scores: m.players.map(() => 0), total: m.total, locked: new Set() }; drawGame(); setInfo('まもなく第 1 問…'); return; }
    if (!game) return;
    if (m.t === 'q') { Object.assign(game, { n: m.n, text: '', len: m.len, cat: m.cat, diff: m.diff, buzz: null, locked: new Set(), answering: false, pickPos: 0, revealed: null, lastMiss: null }); drawGame(); return; }
    if (m.t === 'c') { game.text += m.s; drawQ(); return; }
    if (m.t === 'buzz') { game.buzz = m.seat; game.ansLen = m.len; game.ansMs = m.ms; game.ansStart = performance.now(); game.typed = ''; drawPlayers(); drawControl(); return; }
    if (m.t === 'pick') { game.answering = true; game.cands = m.ch; game.pickPos = m.pos; drawControl(); return; }
    if (m.t === 'typed') { game.typed = m.s; drawControl(); return; }
    if (m.t === 'judge') {
      game.scores[m.seat] = m.score; mark(m.seat, m.ok);
      if (m.seat === game.you) flash(m.ok);
      if (!m.ok) { game.locked.add(m.seat); game.lastMiss = { seat: m.seat, typed: m.typed, why: m.why }; }
      game.buzz = null; game.answering = false; drawPlayers(); drawControl(); return;
    }
    if (m.t === 'reveal') { game.revealed = m; game.text = m.q; game.scores = m.scores; game.buzz = null; game.answering = false; drawGame(); return; }
    if (m.t === 'over') { game.over = true; result(m); return; }
  }
  function setInfo(t) { const w = $('#watch'); if (w) w.textContent = t; }
  function drawGame() {
    app.textContent = '';
    const pl = E('div', 'players'); pl.id = 'players'; app.append(pl);
    const h = E('div', 'qhead'); h.append(E('b', null, game.n ? `第 ${game.n} 問 / ${game.total}` : '準備中'), E('span', null, game.cat ? `${game.cat} · ${'★'.repeat(game.diff)}${'☆'.repeat(5 - game.diff)}` : '')); app.append(h);
    const qb = E('div', 'qbox'); qb.id = 'qbox'; app.append(qb);
    const ar = E('div'); ar.id = 'ans'; app.append(ar);
    const ctl = E('div'); ctl.id = 'ctl'; app.append(ctl);
    const w = E('div', 'watch'); w.id = 'watch'; app.append(w);
    drawPlayers(); drawQ(); drawControl();
  }
  function drawPlayers() {
    const box = $('#players'); if (!box) return; box.textContent = '';
    game.players.forEach((p, i) => { const d = E('div', 'pl' + (i === game.you ? ' me' : '') + (game.buzz === i ? ' buzzing' : '') + (game.locked.has(i) ? ' locked' : '')); d.dataset.seat = i;
      d.append(E('div', 'nm', p.name), E('div', 'sc', String(game.scores[i])), E('div', 'tg', p.rate ? `X ${p.rate}` : p.tier)); box.append(d); });
  }
  function drawQ() {
    const qb = $('#qbox'); if (!qb) return; qb.textContent = '';
    qb.append(document.createTextNode(game.text || ''));
    if (!game.revealed && game.n) qb.append(E('span', 'caret'));
    const ar = $('#ans'); if (ar) { ar.textContent = ''; if (game.revealed) { const d = E('div', 'ansreveal'); d.append(E('small', null, '答え'), E('b', null, game.revealed.ans), E('small', null, game.revealed.yomi)); if (game.revealed.winner != null) d.append(E('div', 'howto', `${game.players[game.revealed.winner].name} が正解！`)); else d.append(E('div', 'howto', 'だれも正解できませんでした')); ar.append(d); } }
  }
  let timerRaf = 0;
  function drawControl() {
    const c = $('#ctl'); if (!c) return; c.textContent = ''; cancelAnimationFrame(timerRaf);
    const w = $('#watch'); if (w) w.textContent = '';
    if (game.revealed || !game.n) return;
    if (game.buzz != null) {
      const slots = E('div', 'slots'); for (let i = 0; i < game.ansLen; i++) slots.append(E('span', i === (game.typed || '').length ? 'cur' : '', (game.typed || '')[i] || ''));
      const tm = E('div', 'timer'), ti = E('i'); tm.append(ti);
      const tick = () => { const left = Math.max(0, 1 - (performance.now() - game.ansStart) / game.ansMs); ti.style.transform = `scaleX(${left})`; if (left > 0 && game.buzz != null) timerRaf = requestAnimationFrame(tick); }; tick();
      const box = E('div', 'answer'); box.append(tm, slots);
      if (game.buzz === game.you && game.answering) { const g = E('div', 'cands'); game.cands.forEach((ch, k) => { const b = E('button', null, ch); b.type = 'button'; b.setAttribute('aria-label', `${k + 1}: ${ch}`); b.onclick = () => choose(ch); g.append(b); }); box.append(g); }
      else if (w) w.append(E('b', null, game.players[game.buzz].name), document.createTextNode(' が答えています…'));
      c.append(box); return;
    }
    const b = E('button', 'buzzer'); b.type = 'button'; b.id = 'buzz'; b.append(document.createTextNode('押す')); b.append(E('small', null, 'スペースキー'));
    b.disabled = game.locked.has(game.you); b.onclick = doBuzz; c.append(b);
    if (game.lastMiss && w) { const p = game.players[game.lastMiss.seat]; w.textContent = `${p.name} は不正解 (${game.lastMiss.why === 'time' ? '時間切れ' : '「' + game.lastMiss.typed + '」'})`; }
  }
  function doBuzz() { if (!game || game.buzz != null || game.revealed || game.locked.has(game.you)) return; const b = $('#buzz'); if (b) b.classList.add('down'); sendWs({ t: 'buzz', n: game.n }); }
  function choose(ch) { if (!game?.answering) return; game.answering = false; sendWs({ t: 'pick', ch }); }
  addEventListener('keydown', (e) => {
    if (!game || game.over) return;
    if (e.code === 'Space') { e.preventDefault(); doBuzz(); }
    const k = Number(e.key); if (game.answering && k >= 1 && k <= 4 && game.cands?.[k - 1]) choose(game.cands[k - 1]);
  });
  function mark(seat, ok) { const d = document.querySelector(`.pl[data-seat="${seat}"]`); if (!d) return; const m = E('div', 'mk ' + (ok ? 'o' : 'x'), ok ? '○' : '×'); d.append(m); setTimeout(() => m.remove(), 900); }
  function flash(ok) { const f = E('div', 'flash ' + (ok ? 'o' : 'x'), ok ? '○' : '×'); document.body.append(f); setTimeout(() => f.remove(), 800); }
  function result(m) {
    app.textContent = ''; const c = E('div', 'card result'); c.append(E('h3', null, '結果'));
    for (const r of m.table) { const row = E('div', 'row'); row.append(E('span', 'pl1', ['🥇', '🥈', '🥉', '4'][r.place - 1] || String(r.place)), E('span', 'nm', (r.seat === game.you ? '⭐ ' : '') + r.name), E('span', 'howto', `○${r.correct} ×${r.wrong}`), E('span', 'sc', `${r.score} 点`)); c.append(row); }
    app.append(c);
    if (m.me) { const a = m.me, b = a.before, rc = E('div', 'card'), rk = E('div', 'rank'), info = E('div', 'info');
      if (a.tier > b.tier) rc.append(E('div', 'promo', `🎉 ランク ${a.tierName} に昇格！${a.tier === 5 ? ' (ここからレート戦)' : ''}`));
      if (a.tier < b.tier) rc.append(E('div', 'promo', `ランク ${a.tierName} に降格…`));
      const d = a.tier === 5 && b.tier === 5 ? a.rate - b.rate : a.tier === b.tier ? a.pts - b.pts : null;
      info.append(E('b', null, `ランク ${a.tierName}`));
      if (d != null) info.append(E('span', 'delta ' + (d >= 0 ? 'up' : 'down'), ` ${d >= 0 ? '+' : ''}${d}${a.tier === 5 ? '' : ' pt'}`));
      if (a.tier < 5) { const bar = E('div', 'bar'), i = E('i'); i.style.width = (a.tier === b.tier ? b.pts : 0) + '%'; bar.append(i); info.append(bar); requestAnimationFrame(() => requestAnimationFrame(() => { i.style.width = a.pts + '%'; })); info.append(E('small', null, `${a.pts} / 100 pt`)); }
      else info.append(E('small', null, `レート ${a.rate}`));
      rk.append(badge(a.tierName, true), info); rc.append(rk); app.append(rc); }
    const again = E('button', 'big', 'もう一度'); again.onclick = queue; const back = E('button', 'sub', 'ホームへ'); back.style.cssText = 'width:100%;margin-top:10px'; back.onclick = home; app.append(again, back);
  }
  home();
})();
